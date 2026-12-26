// Words of a review whose two versions both stop at a sign-in page while `login:` of the config is null. Said at the
// moment the versions come up, by the command that brought them up and by an agent's hook: a rule read at the start of a
// session is not remembered when it is needed. A leaf: the screen's own banner is `SIGN_IN` (unavailable-words.ts).

/** A service whose first page is a sign-in page in both versions, and its path in each. */
export interface SignInStop {
  service: string;
  base: string;
  branch: string;
}

/** The section of `/twinfork-open` that makes a user of the review's own. */
export const SIGN_IN_SECTION = "When the app is behind a sign-in";

const where = ({ service, base, branch }: SignInStop): string =>
  `${service}: ${base === branch ? branch : `${base} in base, ${branch} in the branch`}`;

/** `guide` — the absolute path of the file with that section, in the installed package. */
export const signInLines = (stops: readonly SignInStop[], guide: string): string[] =>
  stops.length
    ? [
        `Both versions answer with a sign-in page (${stops.map(where).join("; ")}), and \`login:\` in .twinfork/config.yml is null: the pages behind the sign-in are not compared.`,
        `If you are an agent, do this now, before anything else: follow the section “${SIGN_IN_SECTION}” of ${guide} — make a user of the review's own, then start the review again as the section says. Where it says no user can be made, tell the person why in one line and go on.`,
        "If you are a person: name a test user in `login:` (docs/guide.md), or ask your agent to do the above.",
      ]
    : [];
