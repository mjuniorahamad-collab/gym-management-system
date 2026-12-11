import { updateDocById } from './firestore'
import { logAudit } from './audit'

/**
 * Mark a member as "Left". Nothing is deleted: the flag only removes them from
 * active lists and the dashboard's daily prompts. Restoring clears the flag, so
 * a returning member keeps their member number and full history.
 */
export async function archiveMember(member, reason = '') {
  if (!member?.id) throw new Error('A member reference is required')
  const archivedAt = new Date().toISOString()
  await updateDocById('members', member.id, { archivedAt, archiveReason: reason })
  await logAudit({
    action: 'archive',
    entity: 'members',
    entityId: member.id,
    details: { name: member.name, reason: reason || undefined },
  })
  return archivedAt
}

export async function restoreMember(member) {
  if (!member?.id) throw new Error('A member reference is required')
  await updateDocById('members', member.id, { archivedAt: null, archiveReason: '' })
  await logAudit({ action: 'restore', entity: 'members', entityId: member.id, details: { name: member.name } })
}
