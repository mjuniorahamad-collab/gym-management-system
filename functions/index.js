/**
 * Gym Management System — Cloud Functions
 *
 * Scheduled jobs (v2 automation layer):
 * 1. dailyBackup               — exports all Firestore collections to Storage
 * 2. membershipExpiryReminders — flags memberships expiring in the next 7 days
 * 3. duesDriftReconciliation   — reports cached dues that disagree with the ledger
 *
 * Deploy:  npm run deploy   (runs `npm run build` first — see predeploy)
 *
 * NOTE: Email/SMS delivery is intentionally left as a TODO. Wire in a provider
 * (e.g. Resend, Twilio, Mailgun) as the `deliver` option in
 * ./projection/reminders.js — there is no provider, and none is called.
 *
 * ## Module system
 *
 * This package is ESM (`"type": "module"`). The projection engine is BUNDLED
 * from the frontend's canonical `src/utils/` into `vendor/projection.mjs` by
 * `npm run build`, because a deployed function cannot import anything outside
 * this directory. `vendor/` is generated output — never edit it by hand, and
 * never add a second copy of the projection logic here.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { firestore, storage } from './projection/admin.js'
import { exportAllCollections } from './projection/backup.js'
import { runExpiryReminderJob, REMINDER_WINDOW_DAYS } from './projection/reminders.js'
import { runDuesDriftJob } from './projection/duesDrift.js'

/**
 * Callable: ask the trusted writer to recompute one member's projection.
 * See ./projection/reproject.js for the authorization chain.
 */
export { reprojectMember } from './projection/reproject.js'

/**
 * Callable: the latest dues-drift reconciliation report for the caller's gym.
 * Owner/admin only; the gym comes from `users/{uid}`, never from the request.
 */
export { getDuesDriftReport } from './projection/duesDriftReport.js'

/**
 * Callable: check-in, check-out and status for a member's personal link.
 * Unauthenticated by design — the link token is the credential. See
 * ./memberSelfService.js for the token and transaction guarantees.
 */
export { memberSelfService } from './memberSelfService.js'

/**
 * Scheduled: close visits left open past each gym's closing time, so the
 * automatic checkout no longer depends on someone opening the Attendance page.
 * See ./autoCheckOut.js.
 */
export { autoCheckOutForgottenVisits } from './autoCheckOut.js'

const STORAGE_BACKUP_PREFIX = 'backups'

/**
 * Daily backup of every collection to Cloud Storage.
 * Reads from emulator-safe environment if configured.
 */
export const dailyBackup = onSchedule(
  {
    schedule: 'every day 02:00',
    timeZone: 'Asia/Kathmandu',
    memory: '256MiB',
  },
  async () => {
    const db = firestore()
    const dateFolder = new Date().toISOString().slice(0, 10)
    // One export path for the job and the restore drill: a drill that verified
    // different code from the one that backs up would prove nothing.
    const dump = await exportAllCollections(db)

    for (const [name, data] of Object.entries(dump)) {
      const bucket = storage().bucket()
      const file = bucket.file(`${STORAGE_BACKUP_PREFIX}/${dateFolder}/${name}.json`)
      await file.save(JSON.stringify(data, null, 2), {
        contentType: 'application/json',
        resumable: false,
      })
      console.log(`Backed up ${name}: ${data.length} docs`)
    }

    await db.collection('auditLog').add({
      action: 'backup',
      entity: 'system',
      entityId: null,
      actor: { name: 'Cloud Function', role: 'system' },
      details: { date: dateFolder },
      timestamp: new Date().toISOString(),
    })

    return { ok: true, date: dateFolder }
  }
)

/**
 * Dues drift reconciliation.
 *
 * Reports (never repairs) membership periods whose cached `amountPaid`,
 * `amountDue` or `paymentStatus` disagree with the ledger computed from the same
 * periods and payments. A deliberate price edit is not drift — it recomputes
 * those fields in the same transaction; see ./projection/duesDrift.js.
 */
export const duesDriftReconciliation = onSchedule(
  {
    schedule: 'every day 03:30',
    timeZone: 'Asia/Kathmandu',
    memory: '256MiB',
  },
  async () => {
    const summary = await runDuesDriftJob(firestore())
    return {
      gyms: summary.gyms,
      driftedMembers: summary.driftedMembers,
      driftedPeriods: summary.driftedPeriods,
      failed: summary.failed,
    }
  }
)

/**
 * Flags memberships expiring within the next 7 days so staff can follow up.
 *
 * Rebuilt on the authoritative membership model: expiry is derived from
 * `memberships` + `membershipFreezes` through the canonical engine, in each
 * gym's own timezone, rather than from `joinDate + plan.durationDays` and a
 * cached `member.status`. The eligibility window is unchanged (0..7 days
 * inclusive). See ./projection/reminders.js for why each old input was wrong.
 *
 * Read-only: it no longer writes an auditLog document per reminded member.
 */
export const membershipExpiryReminders = onSchedule(
  {
    schedule: 'every day 08:00',
    timeZone: 'Asia/Kathmandu',
    memory: '256MiB',
  },
  async () => {
    const result = await runExpiryReminderJob(firestore())
    console.log(
      `Expiring within ${REMINDER_WINDOW_DAYS} days: ${result.due} (delivered ${result.delivered})`
    )
    return { ok: true, ...result, reminders: undefined }
  }
)
