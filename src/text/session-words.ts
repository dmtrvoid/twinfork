// What the journal says of a session the script of `login.create` makes (src/login-session.ts).

/** The variable of `login.create` that names the file of the session. */
export const SESSION_ENV = "TWINFORK_SESSION";

export const SESSION_WORDS = {
  made: "the script made the user's session: both versions sign in with it, past the app's form",
  none: `login.create wrote no session to the file named in ${SESSION_ENV}, and login has no password: nobody can sign in`,
  bad: (why: string) =>
    `the session login.create wrote to the file named in ${SESSION_ENV} cannot be used: ${why}`,
} as const;
