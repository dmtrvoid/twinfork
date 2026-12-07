// The id of a changed file in a review: the server (the branch map's entries) and the portal (the
// review sheets) both name a file by it, so a file of one is the item of the other. A leaf: nothing
// is imported (the portal bundles it too). Same separator as `taskUid` (src/tasks/uid.ts), U+241F.

/** `file␟<path>` — the uid of a changed file's review item. */
export const fileUid = (path: string): string => `file␟${path}`;

/** The prefix of a «tests of base» item's uid: the list and the branch map both know a test item by it. */
export const TEST_UID_PREFIX = "test␟";

/** `test␟<path>` — the uid of the item of a test file the branch changed or deleted. */
export const baseTestUid = (path: string): string => `${TEST_UID_PREFIX}${path}`;

/**
 * The address of a comment on the whole branch — not an item of the list, nothing
 * to accept; `POST review/say {item: BRANCH_UID, type: "remark"}` keeps it in `ReviewFile.branchNotes`.
 */
export const BRANCH_UID = "branch␟";
