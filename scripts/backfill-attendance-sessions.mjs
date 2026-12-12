#!/usr/bin/env node
/**
 * One-time backfill of `attendanceSessions` pointers for legacy open visits.
 *
 * WHY IT IS NEEDED
 *   The scheduled `autoCheckOutForgottenVisits` job finds a forgotten visit
 *   through its session pointer (`attendanceSessions/{gymId}__{memberId}`).
 *   Visits written before pointers existed have no pointer, so the job cannot
 *   see them and they stay open until someone opens the Attendance page.
 *
 *   This script creates the missing pointer for those visits. After it runs,
 *   the normal scheduled sweep closes them at their gym's closing time. The
 *   attendance record itself is not touched.
 *
 * WHAT IT WRITES
 *   One `attendanceSessions/{gymId}__{memberId}` document per member whose
 *   newest visit is open and has no pointer. Fields match the check-in flow:
 *   gymId, memberId, attendanceId, checkIn, checkInDay, source 'backfill',
 *   createdAt. A pointer that already exists is never replaced, because it
 *   belongs to a live session; the write is a transaction that re-checks this.
 *
 *   A member with several open visits gets one pointer, to the newest visit.
 *   Older duplicates stay open and remain the client sweep's job.
 *
 * USAGE
 *   # Read-only. Prints what would change and writes nothing.
 *   node scripts/backfill-attendance-sessions.mjs
 *
 *   # Restrict to one gym (recommended first run).
 *   node scripts/backfill-attendance-sessions.mjs --gym=<gymId>
 *
 *   # Apply. Requires the explicit confirmation token.
 *   node scripts/backfill-attendance-sessions.mjs --gym=<gymId> \
 *     --apply --confirm=BACKFILL-ATTENDANCE-SESSIONS --manifest=backfill-sessions.json
 *
 *   --gym=<id>       only this gymId (default: every gym in the database)
 *   --manifest=<f>   write the created paths as JSON, for a manual undo
 *   --apply          perform the writes (otherwise a dry run)
 *   --confirm=<tok>  second acknowledgement for --apply
 *   --project=<id>   project id (default: projects.default in .firebaserc)
 *   --help
 *
 * UNDO
 *   Undo is deleting the pointer documents listed in the manifest. No attendance
 *   record is changed or deleted, so removing a pointer only makes the visit
 *   invisible to the scheduled sweep again.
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
import { ATTENDANCE_SESSIONS_COLLECTION } from '../src/utils/attendanceBackfill.js'
import { runAttendanceSessionBackfill } from '../functions/backfillAttendanceSessions.js'
import { firestore } from '../functions/projection/admin.js'
import { defaultProject } from './check-live-rules.mjs'

const CONFIRM_TOKEN = 'BACKFILL-ATTENDANCE-SESSIONS'
const COLLECTION = 'attendance'

function usage() {
  console.log(
    [
      'Backfill attendanceSessions pointers for legacy open visits',
      '',
      '  --gym=<id>       restrict to one gymId (default: every gym)',
      '  --manifest=<f>   write created paths as JSON (manual undo list)',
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

  let result
  try {
    result = await runAttendanceSessionBackfill({ db, dryRun: !args.apply, gym: args.gym })
  } catch (err) {
    console.error(`Could not read ${COLLECTION} from ${target}: ${err?.message || err}`)
    process.exit(2)
  }

  console.log(`\n=== attendance session backfill — ${args.apply ? 'APPLY' : 'DRY RUN'} ===\n`)
  console.log(`project          : ${target}`)
  console.log(`scope            : ${args.gym ? `gymId == ${args.gym}` : 'every gym'}`)
  console.log(`docs read        : ${result.examined}`)
  console.log(`open visits      : ${result.openVisits}`)
  console.log(`already pointed  : ${result.skipped.existing}`)
  console.log(`to create        : ${result.planned}`)
  console.log(`duplicate opens  : ${result.skipped.duplicates} (one pointer, newest visit)`)
  console.log(
    `skipped          : no gym ${result.skipped.noGym} · no member ${result.skipped.noMember} ·` +
      ` no id ${result.skipped.noId} · no instant ${result.skipped.noInstant}\n`
  )
  for (const row of result.pointers.slice(0, 15)) {
    console.log(
      `    ${row.id} -> attendance ${row.attendanceId}` +
        `  checkInDay=${row.checkInDay}  checkIn=${row.checkIn}`
    )
  }
  if (result.pointers.length > 15) console.log(`    … and ${result.pointers.length - 15} more`)

  if (!args.apply) {
    console.log(
      '\nNo data was written. Re-run with --apply --confirm=' + CONFIRM_TOKEN + ' to write.\n'
    )
    return
  }

  console.log(`\nCreated ${result.created} pointer(s).`)
  if (result.raced) console.log(`Skipped ${result.raced} pointer(s) that appeared during the run.`)
  for (const failure of result.failures) console.error(`FAILED ${failure.path}: ${failure.error}`)

  if (args.manifest) {
    const manifest = {
      tool: 'backfill-attendance-sessions',
      project: target,
      gymId: args.gym || null,
      appliedAt: new Date().toISOString(),
      examined: result.examined,
      created: result.created,
      raced: result.raced,
      failures: result.failures,
      // Undo = delete exactly these pointer documents.
      undo: {
        collection: ATTENDANCE_SESSIONS_COLLECTION,
        paths: result.createdPaths,
      },
    }
    writeFileSync(args.manifest, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
    console.log(`Manifest written to ${args.manifest}`)
  }

  if (result.failures.length) {
    console.error(`${result.failures.length} pointer(s) FAILED. Review before retrying.`)
    process.exit(1)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`\nAborted: ${err?.message || err}`)
    process.exit(2)
  })
}
