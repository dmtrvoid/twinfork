// A sign-in made through the project's code, past its form: the script of `login.create` makes the review's user and, where the app
// has no form the agent could fill — a code by mail, a second factor, another site —, that user's session too, written as JSON to the
// file named in `TWINFORK_SESSION`. The version's proxy puts it into the browser when the agent signs in (src/proxy/index.ts).
// A leaf: the steps write and check the file, the proxy's registry reads it.
import { readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";

// What a cookie may hold (RFC 6265): anything else would end it early, or begin another header.
const cookieName = z.string().regex(/^[\w!#$%&'*+\-.^`|~]+$/, "not a cookie's name");
const cookieValue = z
  .string()
  .regex(/^[\x21-\x3a\x3c-\x7e]*$/, "encode it: a space, `;` or a letter outside ASCII");
const kept = z.record(z.string(), z.string());

const sessionSchema = z
  .strictObject({
    cookies: z
      .array(
        z.strictObject({
          name: cookieName,
          value: cookieValue,
          path: z
            .string()
            .regex(/^\/[^;\s]*$/, "a path starting with /")
            .default("/"),
          /** The page's own script reads it (a CSRF token): absent — it does not, as of most session cookies. */
          script: z.boolean().default(false),
        }),
      )
      .default([]),
    localStorage: kept.default({}),
    sessionStorage: kept.default({}),
  })
  .refine(
    (s) => s.cookies.length + Object.keys({ ...s.localStorage, ...s.sessionStorage }).length > 0,
    "it holds no cookie and nothing for the browser's storage",
  );

export type LoginSession = z.infer<typeof sessionSchema>;

/** Where the session of a version is kept: beside its folder and its database, gone with them. */
export const sessionFile = (side: { dir: string }): string =>
  join(dirname(side.dir), "session.json");

/** What the script wrote; null — nothing. Throws, naming the place, on what is no session. */
export function readSession(file: string): LoginSession | null {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return null;
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("it is not JSON");
  }
  const read = sessionSchema.safeParse(raw);
  if (read.success) return read.data;
  const issue = read.error.issues[0];
  const at = issue?.path.join(".");
  throw new Error(`${at ? `${at}: ` : ""}${issue?.message}`);
}

/** The session of a version kept from an earlier run; one that does not read is none. */
export function keptSession(side: { dir: string }): LoginSession | null {
  try {
    return readSession(sessionFile(side));
  } catch {
    return null;
  }
}

export const dropSession = (side: { dir: string }) => rmSync(sessionFile(side), { force: true });
