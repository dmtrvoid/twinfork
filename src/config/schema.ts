// .twinfork/config.yml — the only thing review reads. Language-neutral: every action is a
// shell command run in the version's worktree, every service is judged by its HTTP answer.
//
// Every object is strict: a key the schema does not know is an error that
// names it, never dropped. A dropped `userport` once meant a version that talked to the person's own
// API. The keys that earlier versions wrote and later ones removed are the only ones let through, with
// a warning (src/config/load.ts, `LEGACY_KEYS`).
import { z } from "zod";
import { templateProblems } from "./template.js";

const command = z.string().trim().min(1);

export const serviceSchema = z
  .strictObject({
    /** The shell command that starts it; or `static` instead. */
    command: command.optional(),
    /**
     * A folder of files, relative to `cwd`, that Twinfork serves itself (src/static-site): a project that is only files
     * — a landing page with no framework and no server. Instead of `command`.
     */
    static: z.string().trim().min(1).optional(),
    /** Relative to the worktree root. */
    cwd: z.string().default("."),
    /** Env var the service reads its port from; Twinfork assigns the value. */
    portEnv: z.string().min(1),
    /**
     * Port the service holds on the user's machine, when it is not in any .env (a default in the
     * code): `localhost:<it>` in the environment is rewritten to this version's own port.
     */
    userPort: z.number().int().min(1).max(65535).optional(),
    /** GET path; any answer below 500 means ready, a 5xx still answered after 60 s — up with its page failing (`SideState.failing`). */
    health: z.string().startsWith("/").default("/"),
    /**
     * Extra env; values may reference {{<service>.port}}, {{<service>.url}}, {{db.url}} — and {{<service>.port+N}}, the
     * service's port shifted, for a port of the project's own every version would hold otherwise (src/config/template.ts).
     * The service's own address is written as the person's, `http://localhost:<userPort>`: a version gets the one its page is
     * open at, which `{{<service>.url}}`, the server's port, is not (src/env.ts).
     */
    env: z.record(z.string(), z.string()).default({}),
  })
  .refine((s) => (s.command === undefined) !== (s.static === undefined), {
    message:
      "either `command` (how it starts) or `static` (a folder Twinfork serves), not both and not neither",
  });

/**
 * Tests of base on the branch's code: `command` is the project's test command, Twinfork
 * appends the paths of the test files to it (`npm test -- <file>`); `report` — a path, relative to the copy, to the JUnit XML
 * the command writes: with it the item names the failing tests, without it the unit is the file and the runner's output.
 */
export const testSchema = z.strictObject({
  command,
  report: z.string().trim().min(1).optional(),
  /**
   * Patterns of files that look like tests but are not unit tests — e2e specs, whose runner
   * is not `command` (an `e2e/` folder, files named `.e2e.ts`). Out of every run; `init` guesses them from Playwright's and
   * Cypress's configs.
   */
  exclude: z.array(z.string().trim().min(1)).optional(),
});

export const configSchema = z
  .strictObject({
    version: z.literal(1),
    install: command.nullable(),
    database: z
      .strictObject({
        /** Env var holding the connection URL, e.g. DATABASE_URL. */
        env: z.string().min(1),
        /** Sample URL from the project: database name, user and password are reused. */
        url: z
          .string()
          .regex(/^postgres(ql)?:\/\//, { error: "must be a postgres:// URL", abort: true })
          .refine((url) => URL.canParse(url), "must be a URL that can be read"),
      })
      .nullable(),
    migrate: command.nullable(),
    seed: command.nullable(),
    /**
     * null — off. Absent (a config written before the field, or when the project had no tests) — the command `init` would write
     * today, read from package.json of base, or of a branch that brings the first tests (src/pairs/basetests.ts, `testOf`).
     */
    test: testSchema.nullable().optional(),
    services: z
      .record(z.string().regex(/^[a-z][a-z0-9-]*$/, "lowercase name"), serviceSchema)
      .refine((s) => Object.keys(s).length > 0, "at least one service"),
    routes: z.array(z.string().startsWith("/")).default(["/"]),
    login: z
      .strictObject({
        path: z.string(),
        user: z.string(),
        /** Absent — the app has no form to fill: `create` makes the session itself (src/login-session.ts). */
        password: z.string().optional(),
        /** Makes this user in the databases Twinfork makes, after the seed (src/pairs/login-user.ts). */
        create: command.optional(),
      })
      .nullable(),
    /**
     * `same` — both versions draw one sequence of `Math.random`, `crypto.getRandomValues` and `crypto.randomUUID`
     * (src/agent/random.ts): ids a page generates match; `native` — each its browser's own. Absent — `same`.
     */
    random: z.enum(["same", "native"]).optional(),
    /**
     * `on` — the branch's agent tells the branch as reasons (`.twinfork/reasons.json`, src/reasons/): the plugin asks for the
     * file, the review shows the reasons above the list; `off` — neither, the list as before. Absent — `on`. YAML 1.2:
     * `on` and `off` are words, not booleans.
     */
    reasons: z.enum(["on", "off"]).optional(),
    /**
     * `allow` — the person's word that the app's server may work with the Google Sheets it names, in both versions
     * (src/detect/sheets-server.ts). Absent — a project with such a server is not started.
     */
    serverSheets: z.literal("allow").optional(),
    /**
     * The commands scenarios may run in both versions, each allowed by the person in the card of its change and written here by
     * Twinfork (commands.ts). `cwd` — from the root of the repository, that root when absent.
     */
    commands: z
      .array(z.strictObject({ run: command, cwd: z.string().trim().min(1).optional() }))
      .optional(),
  })
  .superRefine((config, ctx) => {
    // A template that names no service, or shifts what cannot shift, is said when the file is read — not when a version
    // starts.
    const names = Object.keys(config.services);
    if (config.login?.create && !config.database) {
      ctx.addIssue({
        code: "custom",
        path: ["login", "create"],
        message:
          "needs `database`: the user is made only in the databases Twinfork makes, never in the project's own",
      });
    }
    if (config.login && config.login.password === undefined && !config.login.create) {
      ctx.addIssue({
        code: "custom",
        path: ["login", "password"],
        message: "needs a password, or `create` whose script writes the user's session",
      });
    }
    for (const [service, s] of Object.entries(config.services)) {
      for (const [key, value] of Object.entries(s.env)) {
        for (const message of templateProblems(value, names)) {
          ctx.addIssue({ code: "custom", path: ["services", service, "env", key], message });
        }
      }
    }
  });

export type Config = z.infer<typeof configSchema>;

/** The reasons mode of the project (`reasons:`): on unless the config says `off`. */
export const reasonsOn = (config: Pick<Config, "reasons">): boolean => config.reasons !== "off";
export type ServiceConfig = z.infer<typeof serviceSchema>;
export type TestConfig = z.infer<typeof testSchema>;
