/**
 * Bundle entry for the member link helpers.
 *
 * The token format must be identical in the browser (which creates and shows
 * the link) and in the Cloud Function (which verifies it). Both read the SAME
 * module, `src/utils/memberLink.js`, which is bundled here by functions/build.mjs
 * for the same reason the projection engine is: a deployed function cannot
 * import from `../../src/`.
 */
export {
  MEMBER_LINK_MAX_LENGTH,
  MEMBER_LINK_PREFIX,
  buildMemberLinkToken,
  memberLinkDocId,
  memberLinkIsUsable,
  memberLinkUrl,
  newLinkSecret,
  parseMemberLinkToken,
  secureEquals,
} from '../../src/utils/memberLink.js'
