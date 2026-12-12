/**
 * Archive ("Left") helpers.
 *
 * A member who has left is never deleted: payments, receipts, attendance and
 * audits must keep pointing at the same person, and a returning member should
 * keep their history and member number. Archiving hides them from the day-to-day
 * screens instead. `archivedAt` is the single flag — an ISO date string, absent
 * on every active member.
 */
export function isArchived(member) {
  return Boolean(member?.archivedAt)
}

export function activeMembers(members = []) {
  return (members || []).filter((member) => !isArchived(member))
}
