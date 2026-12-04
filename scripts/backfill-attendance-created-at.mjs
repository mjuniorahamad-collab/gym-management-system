#!/usr/bin/env node
/**
 * Backfill `createdAt` on attendance records that were saved without it.
 *
 * WHY IT IS NEEDED
 *   `checkInMember` used to write the attendance document with `date`, `checkIn`
 *   and `checkInDay` but no `createdAt`. Every attendance list and report reads
 *   the collection through `orderBy('createdAt', 'desc')`, and Firestore leaves
 *   documents that lack the ordered field OUT of the result set — they are not
 *   sorted last, they are simply absent. So each of those check-ins disappeared
 *   from the Attendance page, the member's history and the reports even though
 *   the write succeeded.
 *
 *   The fix stamps `createdAt` on new records. This script repairs the old ones
 *   so the history reappears in the right place in the list.
 *
 * WHAT IT WRITES
 *   ONE field, `createdAt`, merged onto each attendance document that has none.
 *   Its value is the record's own `checkIn` instant (falling back to `date`),
 *   so the repaired rows sort where they actually happened rather than at the
 *   moment the backfill ran. A row that carries only `checkInDay` is stamped at
 *   that day's UTC midnight and counted separately in the report, because the
 *   gym-local midnight is not knowable from the day alone.
 *
 *   Nothing else is touched: no `updatedAt`, no `checkIn`, no check-out state.
 *   Documents that already have `createdAt` are skipped, so running it twice is
 *   harmless.
 *
 * USAGE
 *   # Read-only. Prints what would change and writes nothing.
 *   node scripts/backfill-attendance-created-at.mjs
 *
 *   # Restrict to one gym (recommended first run).
 *   node scripts/backfill-attendance-created-at.mjs --gym=<gymId>
 *
 *   # Apply. Requires the explicit confirmation token.
 *   node scripts/backfill-attendance-created-at.mjs --gym=<gymId> \
 *     --apply --confirm=BACKFILL-ATTENDANCE-CREATED-AT --manifest=backfill-attendance.json
 *
 *   --gym=<id>       only this gymId (default: every gym in the database)
 *   --manifest=<f>   write the applied paths as JSON, for a manual undo
 *   --apply          perform the writes (otherwise a dry run)
 *   --confirm=<tok>  second acknowledgement for --apply
 *   --help
 *
 * UNDO
 *   Each applied row is listed in the manifest. Undo is deleting the field
 *   again, e.g. in a script: doc.ref.update({ createdAt: FieldValue.delete() }).
 *   A wrong value can also be overwritten by re-running with the correct source
 *   data; nothing here deletes documents.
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

const CONFIRM_TOKEN = 'BACKFILL-ATTENDANCE-CREATED-AT'
const BATCH_SIZE = 400
const COLLECTION = 'attendance'

function usage() {
  console.log(
    [
      'Backfill attendance.createdAt (records missing it are invisible to the list)',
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

/** Firestore Timestamp-like values expose toDate(); treat those as the truth. */
function toInstant(value) {
  if (!value) return null
  if (typeof value.toDate === 'function') {
    const date = value.toDate()
    return Number.isNaN(date.getTime()) ? null : date
  }
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }
  return null
}

/**
 * The instant an attendance row was created, derived from its own data.
 * `source` says which field it came from, so the report can separate rows that
 * only had a calendar day (and therefore got an approximate midnight).
 */
export function createdAtFor(data = {}) {
  const fromCheckIn = toInstant(data.checkIn)
  if (fromCheckIn) return { date: fromCheckIn, source: 'checkIn' }
  const fromDate = toInstant(data.date)
  if (fromDate) return { date: fromDate, source: 'date' }
  const day = String(data.checkInDay || '').slice(0, 10)
  if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    const midnight = new Date(`${day}T00:00:00.000Z`)
    if (!Number.isNaN(midnight.getTime())) return { date: midnight, source: 'checkInDay' }
  }
  return null
}

/** True when the document is missing the field entirely (null counts as missing). */
export function isMissingCreatedAt(data = {}) {
  return data.createdAt === undefined || data.createdAt === null
}

async function readAttendance(db, gym) {
  const base = db.collection(COLLECTION)
  const snapshot = gym ? await base.where('gymId', '==', gym).get() : await base.get()
  return snapshot.docs
}

function printSample(rows) {
  for (const row of rows.slice(0, 10)) {
    console.log(
      `    ${row.id}  ${row.source.padEnd(10)}  -> ${row.date.toISOString()}` +
        `  member=${row.memberId || '(none)'}  gym=${row.gymId || '(none)'}`
    )
  }
  if (rows.length > 10) console.log(`    … and ${rows.length - 10} more`)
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
    docs = await readAttendance(db, args.gym)
  } catch (err) {
    console.error(`Could not read ${COLLECTION} from ${target}: ${err?.message || err}`)
    process.exit(2)
  }

  const missing = docs.filter((doc) => isMissingCreatedAt(doc.data()))
  const planned = []
  const skipped = []
  for (const doc of missing) {
    const data = doc.data()
    const derived = createdAtFor(data)
    if (!derived) {
      skipped.push({ path: doc.ref.path, id: doc.id, gymId: data.gymId || '', memberId: data.memberId || '' })
      continue
    }
    planned.push({
      ref: doc.ref,
      path: doc.ref.path,
      id: doc.id,
      gymId: data.gymId || '',
      memberId: data.memberId || '',
      source: derived.source,
      date: derived.date,
    })
  }

  const approximate = planned.filter((row) => row.source === 'checkInDay').length
  console.log(`\n=== attendance.createdAt backfill — ${args.apply ? 'APPLY' : 'DRY RUN'} ===\n`)
  console.log(`project        : ${target}`)
  console.log(`scope          : ${args.gym ? `gymId == ${args.gym}` : 'every gym'}`)
  console.log(`documents read : ${docs.length}`)
  console.log(`already stamped: ${docs.length - missing.length}`)
  console.log(`missing        : ${missing.length}`)
  console.log(`to stamp       : ${planned.length}`)
  if (approximate) console.log(`  of which dated only by checkInDay (UTC midnight): ${approximate}`)
  console.log(`unusable       : ${skipped.length} (no checkIn, date or checkInDay — left untouched)\n`)
  if (planned.length) printSample(planned)
  for (const row of skipped.slice(0, 20)) console.log(`    SKIP ${row.path}  (no usable timestamp)`)
  if (skipped.length > 20) console.log(`    … and ${skipped.length - 20} more skipped`)

  if (!args.apply) {
    console.log(
      '\nNo data was written. Re-run with --apply --confirm=' +
        CONFIRM_TOKEN +
        (args.manifest ? '' : ' --manifest=<file>') +
        ' to write.\n'
    )
    if (skipped.length) process.exitCode = 0
    return
  }

  let written = 0
  const failures = []
  for (let i = 0; i < planned.length; i += BATCH_SIZE) {
    const chunk = planned.slice(i, i + BATCH_SIZE)
    const batch = db.batch()
    for (const row of chunk) batch.set(row.ref, { createdAt: row.date }, { merge: true })
    try {
      await batch.commit()
      written += chunk.length
      console.log(`committed ${written}/${planned.length}`)
    } catch (err) {
      // A failed batch commits nothing, so this chunk is genuinely untouched.
      // Record every path in it and carry on: a partial repair is better than
      // none, and the manifest still has to be an honest undo list.
      for (const row of chunk) failures.push({ path: row.path, error: err?.message || String(err) })
      console.error(`batch starting at ${chunk[0].path} failed: ${err?.message || err}`)
    }
  }

  if (args.manifest) {
    const manifest = {
      tool: 'backfill-attendance-created-at',
      project: target,
      gymId: args.gym || null,
      appliedAt: new Date().toISOString(),
      examined: docs.length,
      stamped: written,
      skipped,
      failures,
      // Undo = FieldValue.delete() on createdAt for exactly these paths.
      undo: { field: 'createdAt', paths: planned.slice(0, written).map((row) => row.path) },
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
