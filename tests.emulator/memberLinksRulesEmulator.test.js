/**
 * MEMBER SELF CHECK-IN LINK RULES
 *
 * `memberLinks/{gymId}__{memberId}` holds the token a member's phone uses. The
 * token grants attendance writes, so who may READ, CREATE and DELETE it matters
 * as much as the token format itself.
 *
 * Ids are `mlr-` prefixed so this suite cannot disturb the others that share the
 * single emulator.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing'
import { getDoc, setDoc } from 'firebase/firestore'

const PROJECT_ID = 'demo-himalye-gym'
const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080'
const [HOST, PORT_RAW = '8080'] = emulatorHost.split(':')
const PORT = Number(PORT_RAW)
const rules = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8')

const GYM_A = 'mlr-gym-a'
const GYM_B = 'mlr-gym-b'

const A = {
  owner: 'mlr-owner-a',
  admin: 'mlr-admin-a',
  trainer: 'mlr-trainer-a',
  frontDesk: 'mlr-front-desk-a',
}
const B = { frontDesk: 'mlr-front-desk-b' }
const UNBOUND = 'mlr-unbound'

const LINK_ID = `${GYM_A}__mlr-member-1`
const TOKEN = 'ml1.bWxyLWd5bS1h.bWxyLW1lbWJlci0x.' + 'a'.repeat(43)

let env

function client(uid) {
  return env.authenticatedContext(uid).firestore()
}

function linkPayload(overrides = {}) {
  return {
    gymId: GYM_A,
    memberId: 'mlr-member-1',
    memberName: 'Asha',
    token: TOKEN,
    createdBy: A.frontDesk,
    ...overrides,
  }
}

describe('memberLinks rules', () => {
  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { host: HOST, port: PORT, rules },
    })
    await env.withSecurityRulesDisabled(async (ctx) => {
      const fs = ctx.firestore()
      await fs.doc(`gyms/${GYM_A}`).set({ ownerUid: A.owner, name: 'Gym A' })
      await fs.doc(`gyms/${GYM_B}`).set({ ownerUid: 'mlr-owner-b', name: 'Gym B' })
      await fs.doc(`users/${A.owner}`).set({ role: 'owner', gymId: GYM_A })
      await fs.doc(`users/${A.admin}`).set({ role: 'admin', gymId: GYM_A })
      await fs.doc(`users/${A.trainer}`).set({ role: 'trainer', gymId: GYM_A })
      await fs.doc(`users/${A.frontDesk}`).set({ role: 'front-desk', gymId: GYM_A })
      await fs.doc(`users/${B.frontDesk}`).set({ role: 'front-desk', gymId: GYM_B })
      await fs.doc(`users/${UNBOUND}`).set({ role: 'admin' })
    })
  })

  afterAll(async () => env.cleanup())

  it('lets the front desk create the link for its own member', async () => {
    await assertSucceeds(setDoc(client(A.frontDesk).doc(`memberLinks/${LINK_ID}`), linkPayload()))
  })

  it('lets same-gym staff read the link so it can be copied again', async () => {
    await assertSucceeds(getDoc(client(A.owner).doc(`memberLinks/${LINK_ID}`)))
    await assertSucceeds(getDoc(client(A.trainer).doc(`memberLinks/${LINK_ID}`)))
  })

  it('denies a trainer creating a member credential', async () => {
    await assertFails(
      setDoc(client(A.trainer).doc(`memberLinks/${GYM_A}__mlr-member-t`), linkPayload({ memberId: 'mlr-member-t' }))
    )
  })

  it('denies another gym reading or writing the link', async () => {
    await assertFails(getDoc(client(B.frontDesk).doc(`memberLinks/${LINK_ID}`)))
    await assertFails(
      setDoc(client(B.frontDesk).doc(`memberLinks/${LINK_ID}`), linkPayload({ gymId: GYM_B, createdBy: B.frontDesk }))
    )
  })

  it('denies an unbound caller and an unauthenticated caller', async () => {
    await assertFails(
      setDoc(client(UNBOUND).doc(`memberLinks/${GYM_A}__mlr-member-u`), linkPayload({ memberId: 'mlr-member-u' }))
    )
    await assertFails(
      getDoc(env.unauthenticatedContext().firestore().doc(`memberLinks/${LINK_ID}`))
    )
  })

  it('denies a document id that does not name its own gym and member', async () => {
    await assertFails(
      setDoc(client(A.frontDesk).doc(`memberLinks/${GYM_A}__mlr-someone-else`), linkPayload())
    )
  })

  it('denies a write that claims another gym', async () => {
    await assertFails(
      setDoc(client(A.frontDesk).doc(`memberLinks/${LINK_ID}`), linkPayload({ gymId: GYM_B }))
    )
  })

  it('denies a link with no token', async () => {
    await assertFails(
      setDoc(client(A.frontDesk).doc(`memberLinks/${GYM_A}__mlr-no-token`), linkPayload({ memberId: 'mlr-no-token', token: '' }))
    )
  })

  it('lets the front desk revoke its own link, and denies another gym', async () => {
    await assertFails(client(B.frontDesk).doc(`memberLinks/${LINK_ID}`).delete())
    await assertSucceeds(client(A.frontDesk).doc(`memberLinks/${LINK_ID}`).delete())
    expect((await getDoc(client(A.owner).doc(`memberLinks/${LINK_ID}`))).exists()).toBe(false)
  })
})
