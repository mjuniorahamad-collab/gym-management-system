/**
 * The value stored in `member.searchName` — the lowercased name the members
 * list sorts and searches on.
 *
 * The list is a Firestore range query (`searchName >= term` and
 * `searchName <= term + '\uf8ff'`, ordered by `searchName`), and Firestore
 * excludes documents that lack the ordered field. A member written without
 * `searchName` is therefore not "sorted last" — it is absent from the list and
 * from every search, while collection counts elsewhere still include it.
 *
 * So every path that creates a member has to stamp this field, and they all
 * have to stamp the same value: the member form, the lead conversion, and the
 * backfill script for records written before either did. That is what this
 * shared helper is for — it exists so those three cannot drift apart.
 */
export function memberSearchName(name) {
  return String(name ?? '').toLowerCase()
}
