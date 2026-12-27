// Why the way to a change was not checked out of sight (src/compare/unseen-walk.ts): one line under it in the agent's terminal.
export const UNSEEN = {
  writes: "a step on the way sends something to the server, and this check writes nothing",
  asks: "the app asks the person a question on the way",
  leaves: "the way leaves the app",
  kept: "the app keeps something in the browser on the way, and this check does not carry it from page to page",
  back: "a step goes back in the browser's history, and this check has none of its own",
  data: "the way prepares data or answers, and this check changes none",
  acts: "the way signs out or opens an address that acts by itself, and the versions on screen share its session",
  notSignedIn: "the test user could not be signed in",
  signIn: "the app asks to sign in on the way",
  slow: "the app did not answer in time",
  down: "a version of the app does not answer",
  hidden: "the window it was tried in is not on screen",
  over: "the check ended before this way did",
} as const;

export type Unchecked = keyof typeof UNSEEN;
