/**
 * The review of a branch, by its name: the one address a person is given. While the pair starts it shows the start, then
 * the comparison — `/pair/<hash>` is the environment's page, not the review.
 */
export const reviewAddress = (origin: string, branch: string): string =>
  `${origin}/review/${encodeURIComponent(branch)}`;

/**
 * The mark of «Open now, without waiting»: the window opened with it goes straight to the comparison — the person has
 * already said they will not wait for the steps. The keeper adds it; nothing of a request is ever in an address.
 */
export const NOW_MARK = "now";
export const reviewAddressNow = (origin: string, branch: string): string =>
  `${reviewAddress(origin, branch)}?${NOW_MARK}=1`;
