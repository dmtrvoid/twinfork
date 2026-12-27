// A project whose own server works with Google Sheets. What a page sends is held in the page (src/agent/sheets-fence.ts);
// what a server sends no browser sees, and both versions would write into the person's real table. So the start of a pair
// refuses to run such a server until the person says that it may (`serverSheets: allow`).
//
// Read from the code: a library of Google Sheets that servers use, or the address of the API or of an Apps Script in a file a
// server runs or in a variable no page gets. A server that asks only for the read-only scope is let through. Not seen: an
// address put together from pieces, a client of another kind (a queue, Zapier).
import { posix } from "node:path";
import type { Config } from "../config/schema.js";
import { DOTENV_FILES } from "../envvars.js";
import { parseWithLines } from "./env/dotenv.js";
import { walkSources } from "./env/walk.js";
import type { ProjectFiles } from "./types.js";

export interface SheetsServerSign {
  /** What says so: a library's name, «Google Sheets API», «Apps Script». */
  by: string;
  /** `server/save.ts:3`, `.env:1`. */
  source: string;
}

/** Libraries by the way the code names them. */
const LIBRARY: Array<[RegExp, string]> = [
  [/["']@googleapis\/sheets["']/, "@googleapis/sheets"],
  [/\bgoogle\.sheets\(/, "googleapis"],
  [/^\s*(?:import|from)\s+(?:gspread|pygsheets)\b/m, "gspread"],
  [/\bbuild\(\s*["']sheets["']/, "google-api-python-client"],
  [/["']google\.golang\.org\/api\/sheets\//, "google.golang.org/api/sheets"],
  [/\bGoogle(?:_Service_|\\Service\\)Sheets\b/, "google/apiclient"],
  [/google\/apis\/sheets_v4/, "google-apis-sheets_v4"],
  [/\bcom\.google\.api\.services\.sheets\b/, "google-api-services-sheets"],
];
/** It runs in a page too: a server's by the file it is in or by the service account it signs in with. */
const EITHER: [RegExp, string] = [/["']google-spreadsheet["']/, "google-spreadsheet"];
const SERVICE_ACCOUNT =
  /["']google-auth-library["']|\bservice_account\b|\bprivate_key\b|\bPRIVATE_KEY\b/;
const ADDRESS: Array<[RegExp, string]> = [
  [/\bscript\.google\.com\/macros\//, "Apps Script"],
  [/\bsheets\.googleapis\.com\//, "Google Sheets API"],
];

/**
 * A file a server runs: by the folders and names frameworks give them, or by React's own mark. `src/api/` is not one: pages
 * keep their own calls there.
 */
const SERVER_FILE =
  /^(?:apps\/)?(?:api|functions)\/|(?:^|\/)(?:pages\/api|netlify\/functions|server|backend)\/|(?:^|\/)(?:server|route|\+server|\+page\.server|\+layout\.server|middleware)\.[cm]?[jt]sx?$|\.server\.[cm]?[jt]sx?$|\.(?:py|rb|go|php|java|kt|cs|rs)$/;
const USE_SERVER = /^\s*["']use server["']/m;

/** A variable the bundler puts into the page: what is in it, the page asks. */
const PAGE_VARIABLE = /^(?:VITE|NEXT_PUBLIC|REACT_APP|NUXT_PUBLIC|PUBLIC|EXPO_PUBLIC|GATSBY)_/;

const READ_ONLY = /auth\/(?:spreadsheets|drive)\.readonly/;
const READ_WRITE = /auth\/(?:spreadsheets|drive)(?:\.file)?(?![\w.])/;

const lineOf = (text: string, at: number) => text.slice(0, at).split("\n").length;

/** The signs in `project`; `folders` — where its .env files are read. */
export function sheetsServer(project: ProjectFiles, folders: string[] = ["."]): SheetsServerSign[] {
  const found: SheetsServerSign[] = [];
  let readOnly = false;
  let readWrite = false;
  walkSources(project, (rel, text) => {
    readOnly ||= READ_ONLY.test(text);
    readWrite ||= READ_WRITE.test(text);
    const server = SERVER_FILE.test(rel) || USE_SERVER.test(text);
    const signs = [
      ...LIBRARY,
      ...(server || SERVICE_ACCOUNT.test(text) ? [EITHER] : []),
      ...(server ? ADDRESS : []),
    ];
    for (const [re, by] of signs) {
      const m = re.exec(text);
      if (m) found.push({ by, source: `${rel}:${lineOf(text, m.index)}` });
    }
  });
  const files = new Set(
    [".", ...folders].flatMap((f) => DOTENV_FILES.map((e) => posix.join(f, e))),
  );
  for (const file of files) {
    for (const [name, { value, line }] of parseWithLines(project.read(file) ?? "")) {
      const by = PAGE_VARIABLE.test(name) ? undefined : ADDRESS.find(([re]) => re.test(value))?.[1];
      if (by) found.push({ by: `${by} in ${name}`, source: `${file}:${line}` });
    }
  }
  const scripts = found.filter((f) => f.by.startsWith("Apps Script"));
  // The scope is the API's: a script does what it was written to do.
  return readOnly && !readWrite ? scripts : found;
}

/** The start of a version refused to run such a server: the message says the way on, and whose word it takes. */
export class SheetsServerError extends Error {}

/** Why the start stops, when it does; null — it goes on. `projects`: the main checkout and the version's folder. */
export function sheetsServerRefusal(
  projects: ProjectFiles[],
  config: Pick<Config, "serverSheets" | "services">,
): string | null {
  if (config.serverSheets === "allow") return null;
  const folders = Object.values(config.services).map((s) => s.cwd);
  const seen = new Map(
    projects.flatMap((p) => sheetsServer(p, folders)).map((s) => [`${s.by}|${s.source}`, s]),
  );
  const signs = [...seen.values()];
  if (!signs.length) return null;
  const shown = signs.slice(0, 3).map((s) => `${s.by} (${s.source})`);
  const more = signs.length > 3 ? ` and ${signs.length - 3} more` : "";
  return `the app's server works with Google Sheets — ${shown.join(", ")}${more}. A review runs two versions of it, and both would write to your real table: Twinfork can stop a page from doing that, not a server. Only the person whose table it is can let it run: if it is a test table, or the server only reads it, set \`serverSheets: allow\` in .twinfork/config.yml.`;
}
