/**
 * Staff side of the member self check-in link.
 *
 * The link document lives at `memberLinks/{gymId}__{memberId}`. It carries the
 * token, so a staff member can re-copy the same link later without rotating it.
 * The document is readable only by staff of its own gym (firestore.rules); the
 * member reads nothing directly — the Cloud Function answers their phone.
 *
 * Revoking deletes the document, which makes the old token fail immediately.
 */
import { auth } from '@/firebase'
import { getById, removeDoc, upsertDoc } from './firestore'
import { DEMO_GYM_ID, getGymId } from './ownerContext'
import {
  buildMemberLinkToken,
  memberLinkDocId,
  newLinkSecret,
} from '@/utils/memberLink'

/** The member's current link, or null when none exists. */
export async function getMemberLink(memberId) {
  if (!memberId) return null
  const gymId = getGymId() || DEMO_GYM_ID
  const docId = memberLinkDocId(gymId, memberId)
  if (!docId) return null
  const link = await getById('memberLinks', docId)
  return link?.token ? link : null
}

/**
 * Return the existing link, or create one.
 *
 * Reusing the stored token is deliberate: a link already sent to a member must
 * keep working. Rotating it is the explicit Revoke + Create path.
 */
export async function ensureMemberLink({ memberId, memberName }) {
  if (!memberId) throw new Error('A member is required to create a link')
  const existing = await getMemberLink(memberId)
  if (existing) return existing

  const gymId = getGymId() || DEMO_GYM_ID
  const docId = memberLinkDocId(gymId, memberId)
  if (!docId) throw new Error('This member cannot have a check-in link')

  const token = buildMemberLinkToken({
    gymId,
    memberId,
    secret: newLinkSecret(),
  })

  await upsertDoc('memberLinks', docId, {
    gymId,
    memberId,
    memberName: String(memberName || '').trim(),
    token,
    createdBy: auth?.currentUser?.uid || 'demo',
  })

  return { id: docId, memberId, memberName, token }
}

/** Kill the link. Any phone still holding it gets rejected on the next action. */
export async function revokeMemberLink(memberId) {
  if (!memberId) return
  const gymId = getGymId() || DEMO_GYM_ID
  const docId = memberLinkDocId(gymId, memberId)
  if (!docId) return
  await removeDoc('memberLinks', docId)
}
