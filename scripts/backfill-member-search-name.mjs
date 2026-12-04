#!/usr/bin/env node
/**
 * Backfill `searchName` on members that were saved without it.
 *
 * WHY IT IS NEEDED
 *   The members list is a Firestore range query on `searchName`:
 *
 *     orderBy('searchName', 'asc')  +  searchName >= term, <= term + '\uf8ff'
 *
 *   Firestore leaves documents without the ordered field OUT of the result
 *   set entirely. Members registered from the member form carry `searchName`
 *   (the lowercased name) and appear normally; members created by converting a
 *   lead did not, so the very record the front desk had just created was
 *   missing from the members list and from every search — while the dashboard,
 *   which counts the collection another way, still showed the higher total.
 *
 *   The fix writes `searchName` on lead conversion. This script repairs the
 *   members that were already converted without it.
 *
 * WHAT IT WRITES
 *   ONE field, `searchName`, on each member document whose value is missing or
 *   an empty string. Its value comes from `memberSearchName()` — the same
 *   helper the member form and the lead conversion both use — so a repaired
 *   row is indistinguishable from one written by the app. Rows that already
 *   have a value are skipped, so a second run is harmless.
 *
 *   Fields such as `status` are deliberately NOT touched here: the member's
 *   period ledgers are the authority for those, and a backfill is not the
 *   place to re-derive them.
 *
 * USAGE
 *   # Read-only. Prints what would change and writes nothing.
 *   node scripts/backfill-member-search-name.mjs
 *
 *   # Restrict to one gym (recommended first run).
 *   node scripts/backfill-member-search-name.mjs --gym=<gymId>
 *
 *   # Apply. Requires the explicit confirmation token.
 *   node scripts/backfill-member-search-name.mjs --gym=<gymId> \
 *     --apply --confirm=BACKFILL-MEMBER-SEARCH-NAME --manifest=backfill-members.json
 *
 *   --gym=<id>       only this gymId (default: every gym in the database)
 *   --manifest=<f>   write the applied paths as JSON, for a manual undo
 *   --apply          perform the writes (otherwise a dry run)
 *   --confirm=<tok>  second acknowledgement for --apply
 *   --help
 *
 * UNDO
 *   Each applied row is listed in the manifest. Undo is deleting the field
 *   again: doc.ref.update({ searchName: FieldValue.delete() }). No document is
 *   ever deleted, and no other field is rewritten.
 *
 * NEEDS
 *   `npm ci --prefix functions` (the Admin SDK lives there) and Application
 *   Default Credentials: GOOGLE_APPLICATION_CREDENTIALS, a logged-in gcloud, or
 *   FIRESTORE_EMULATOR_HOST for a rehearsal.
 *
 * EXIT  0 done · 1 some writes failed · 2 could not run (usage, credentials)
 */

import { writeFileSync } from 'node:fs'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { firestore } from '../functions/projection/admin.js'
import { defaultProject } from './check-live-rules.mjs'
import { memberSearchName } from '../src/utils/memberSearch.js'

const CONFIRM_TOKEN = 'BACKFILL-MEMBER-SEARCH-NAME'
const BATCH_SIZE = 400
const COLLECTION = 'members'

function usage() {
  console.log(
    [
      'Backfill member.searchName (members missing it are invisible to the list and search)',
      '',
      '  --gym=<id>       restrict to one gymId (default: every gym)',
      '  --manifest=<f>   write applied paths as JSON (manual undo list)',
      '  --apply          perform the writes (otherwise a dry run)',
      `  --confirm=${CONFIRM_TOKEN}`,
      '  --project=<id>   project id (default: projects.default in .firebaserc)',
      '  --help',
      '',
      'Needs npm ci --prefix functions and Application Default Credentials.',
      'Exit 0 = done · 1 = some writes failed · 2 = could not run',
    ].join('\n')
  )
}

export function parseArgs(argv) {
  const args = { gym: '', manifest: '', project: '', apply: false, confirm: '', help: false }
  for (const raw of argv) {
    const [key, ...rest] = String(raw).replace(/^--/, '').split('=')
    const value = rest.join('=')
    if (key === 'help') args.help = true
    else if (key === 'apply') args.apply = true
    else if (key === 'gym' && value) args.gym = value
    else if (key === 'manifest' && value) args.manifest = value
    else if (key === 'project' && value) args.project = value
    else if (key === 'confirm') args.confirm = value
    else throw new Error(`Unknown option --${key}${value ? '' : ' (a value is required)'}`)
  }
  return args
}

/** Missing or empty: both are excluded from, or mis-sorted in, the range query. */
export function isMissingSearchName(data = {}) {
  return typeof data.searchName !== 'string' || data.searchName.trim() === ''
}

/**
 * The value to write for one member, or null when the document has no usable
 * name (a row like that needs a human, not a guess).
 */
export function searchNameFor(data = {}) {
  const value = memberSearchName(data.name)
  return value === '' ? null : value
}

async function readMembers(db, gym) {
  const base = db.collection(COLLECTION)
  const snapshot = gym ? await base.where('gymId', '==', gym).get() : await base.get()
  return snapshot.docs
}

async function main() {
  let args
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (err) {
    console.error(err.message)
    usage()
    process.exit(2)
  }
  if (args.help) {
    usage()
    return
  }
  if (args.apply && args.confirm !== CONFIRM_TOKEN) {
    console.error(`--apply needs --confirm=${CONFIRM_TOKEN}`)
    process.exit(2)
  }

  const project = args.project || defaultProject()
  const db = firestore(project ? { projectId: project } : {})
  const target = project || '(project resolved from credentials)'

  let docs
  try {
    docs = await readMembers(db, args.gym)
  } catch (err) {
    console.error(`Could not read ${COLLECTION} from ${target}: ${err?.message || err}`)
    process.exit(2)
  }

  const missing = docs.filter((doc) => isMissingSearchName(doc.data()))
  const planned = []
  const skipped = []
  for (const doc of missing) {
    const data = doc.data()
    const value = searchNameFor(data)
    if (value === null) {
      skipped.push({
        path: doc.ref.path,
        id: doc.id,
        gymId: data.gymId || '',
        memberNo: data.memberNo || '',
        reason: 'no usable name',
      })
      continue
    }
    planned.push({
      ref: doc.ref,
      path: doc.ref.path,
      id: doc.id,
      gymId: data.gymId || '',
      memberNo: data.memberNo || '',
      name: data.name || '',
      searchName: value,
    })
  }

  console.log(`\n=== member.searchName backfill — ${args.apply ? 'APPLY' : 'DRY RUN'} ===\n`)
  console.log(`project        : ${target}`)
  console.log(`scope          : ${args.gym ? `gymId == ${args.gym}` : 'every gym'}`)
  console.log(`documents read : ${docs.length}`)
  console.log(`already set    : ${docs.length - missing.length}`)
  console.log(`missing        : ${missing.length}`)
  console.log(`to stamp       : ${planned.length}`)
  console.log(`unusable       : ${skipped.length} (no name — left untouched)\n`)
  for (const row of planned.slice(0, 15)) {
    console.log(
      `    ${row.memberNo || row.id}  "${row.name}" -> "${row.searchName}"` +
        `  gym=${row.gymId || '(none)'}`
    )
  }
  if (planned.length > 15) console.log(`    … and ${planned.length - 15} more`)
  for (const row of skipped) console.log(`    SKIP ${row.path}  (${row.reason})`)

  if (!args.apply) {
    console.log(
      '\nNo data was written. Re-run with --apply --confirm=' +
        CONFIRM_TOKEN +
        (args.manifest ? '' : ' --manifest=<file>') +
        ' to write.\n'
    )
    return
  }

  let written = 0
  const failures = []
  for (let i = 0; i < planned.length; i += BATCH_SIZE) {
    const chunk = planned.slice(i, i + BATCH_SIZE)
    const batch = db.batch()
    for (const row of chunk) batch.set(row.ref, { searchName: row.searchName }, { merge: true })
    try {
      await batch.commit()
      written += chunk.length
      console.log(`committed ${written}/${planned.length}`)
    } catch (err) {
      // A failed batch commits nothing, so this chunk is untouched. Record its
      // paths and continue: a partial repair still helps, and the manifest must
      // stay an honest undo list.
      for (const row of chunk) failures.push({ path: row.path, error: err?.message || String(err) })
      console.error(`batch starting at ${chunk[0].path} failed: ${err?.message || err}`)
    }
  }

  if (args.manifest) {
    const manifest = {
      tool: 'backfill-member-search-name',
      project: target,
      gymId: args.gym || null,
      appliedAt: new Date().toISOString(),
      examined: docs.length,
      stamped: written,
      skipped,
      failures,
      // Undo = FieldValue.delete() on searchName for exactly these paths.
      undo: { field: 'searchName', paths: planned.slice(0, written).map((row) => row.path) },
    }
    writeFileSync(args.manifest, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
    console.log(`\nManifest written to ${args.manifest}`)
  }

  console.log(`\nStamped ${written} document(s).`)
  if (failures.length) {
    console.error(`${failures.length} document(s) FAILED. Review before retrying.`)
    process.exit(1)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`\nAborted: ${err?.message || err}`)
    process.exit(2)
  })
}
