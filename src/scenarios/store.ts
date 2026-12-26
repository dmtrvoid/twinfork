// How scenarios are read and written, given the two places they live in (dirs.ts finds them):
// - the branch's files (the agent's, and the person's once sent back) are read at its tip, so
//   Twinfork only reads them; on a clash of names the branch's file wins;
// - the person's recordings are Twinfork's own: saved, renamed and deleted here.
// A file that does not parse is listed with its error — the list never fails because of one file.
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { writeAtomic } from "../fs-atomic.js";
import { HttpError } from "../http-error.js";
import { jsonLine, unreadable } from "../text/form-words.js";
import { SCENARIO_IN_BRANCH } from "../text/review-words.js";
import { AGENT_SCENARIOS } from "../twinfork-files.js";
import type { ScenarioDirs } from "./dirs.js";
import {
  parseScenario,
  type ScenarioFile,
  type ScenarioInfo,
  type ScenarioSource,
  serialize,
} from "./format.js";
import { defaultName, validName } from "./names.js";

const badName = (name: string) =>
  new HttpError(400, `Name “${name}” is not allowed: letters, digits, “-”, “_”, “.”`);

export class ScenarioStore {
  constructor(private dirs: ScenarioDirs) {}

  /** The person's file of `name`. */
  private file(name: string): string {
    return join(this.dirs.person, `${name}.json`);
  }

  private stems(source: ScenarioSource): string[] {
    if (source === "agent") return this.dirs.agent.names();
    const dir = this.dirs.person;
    if (!existsSync(dir)) return [];
    try {
      return readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .map((f) => f.slice(0, -".json".length))
        .sort();
    } catch {
      return [];
    }
  }

  /** The text of `name` in `source`; null — there is none. */
  private text(source: ScenarioSource, name: string): string | null {
    if (source === "agent") return this.dirs.agent.text(name);
    return existsSync(this.file(name)) ? readFileSync(this.file(name), "utf8") : null;
  }

  /** The branch has a file of `name`: it is the scenario, and the person's name is taken. */
  private inBranch(name: string): boolean {
    return this.text("agent", name) !== null;
  }

  private load(
    source: ScenarioSource,
    name: string,
  ): { ok: true; scenario: ScenarioFile } | { ok: false; error: string } {
    if (!validName(name))
      return { ok: false, error: `File name “${name}” is not a valid scenario name` };
    // The file's name alone: no path of the review's own files goes onto the screen.
    const file = `${name}.json`;
    let text: string | null = null;
    let json: unknown;
    try {
      text = this.text(source, name) ?? "";
      json = JSON.parse(text);
    } catch (e) {
      const error =
        text === null ? `${file} cannot be read` : unreadable(file, "JSON", jsonLine(text, e));
      return { ok: false, error };
    }
    const r = parseScenario(json, { name, source });
    // The file name is the name, and the folder is the source: a `name` or `source` field that
    // disagrees is not worth an error.
    return r.ok ? { ok: true, scenario: { ...r.scenario, name, source } } : r;
  }

  /** Every scenario of the branch; on a clash of names the branch's file wins. */
  list(): ScenarioInfo[] {
    const out: ScenarioInfo[] = [];
    for (const name of new Set([...this.stems("agent"), ...this.stems("person")])) {
      const source = this.inBranch(name) ? "agent" : "person";
      const r = this.load(source, name);
      out.push(
        r.ok
          ? { name, source, start: r.scenario.start, steps: r.scenario.steps.length }
          : { name, source, start: "", steps: 0, error: r.error },
      );
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** The scenario `name`: the branch's file, else the person's. */
  read(name: string): ScenarioFile {
    if (!validName(name)) throw badName(name);
    const source = this.inBranch(name) ? "agent" : "person";
    if (this.text(source, name) === null) throw new HttpError(404, `No scenario “${name}”`);
    const r = this.load(source, name);
    if (!r.ok) throw new HttpError(422, r.error);
    return r.scenario;
  }

  /** Save (create or replace) the person's scenario; the body is validated like any file. */
  save(name: string, json: unknown): ScenarioFile {
    if (!validName(name)) throw badName(name);
    if (this.inBranch(name)) throw new HttpError(409, `Name “${name}” is taken`);
    const r = parseScenario(json, { name, source: "person" });
    if (!r.ok) throw new HttpError(400, r.error);
    const scenario: ScenarioFile = { ...r.scenario, name, source: "person" };
    writeAtomic(this.file(name), serialize(scenario));
    return scenario;
  }

  /** The person's file of `name`; the agent's cannot be touched. */
  private owned(name: string): void {
    if (!validName(name)) throw badName(name);
    if (existsSync(this.file(name))) return;
    if (this.inBranch(name)) {
      throw new HttpError(403, SCENARIO_IN_BRANCH.onlyRun(name));
    }
    throw new HttpError(404, `No scenario “${name}”`);
  }

  rename(from: string, to: string): ScenarioFile {
    this.owned(from);
    if (!validName(to)) throw badName(to);
    if (to !== from && (existsSync(this.file(to)) || this.inBranch(to))) {
      throw new HttpError(409, `Name “${to}” is taken`);
    }
    const renamed = this.save(to, { ...this.read(from), name: to });
    if (to !== from) rmSync(this.file(from), { force: true });
    return renamed;
  }

  remove(name: string): void {
    this.owned(name);
    rmSync(this.file(name));
  }

  /**
   * What goes into the branch with the remarks («Send back to agent»): the scenarios the agent may
   * follow, as the tab lists them (a broken file left out), and the person's recordings as files of
   * `.twinfork/scenarios/` — each as it is on disk, a broken one too (the agent sees what was there).
   */
  forBranch(): {
    scenarios: Array<{ name: string; start: string }>;
    files: Record<string, string>;
  } {
    const scenarios = this.list()
      .filter((sc) => !sc.error)
      .map(({ name, start }) => ({ name, start }));
    const files: Record<string, string> = {};
    for (const name of this.stems("person")) {
      if (this.inBranch(name)) continue; // the branch's file is the scenario; never put over it
      const text = this.text("person", name);
      if (text !== null) files[`${AGENT_SCENARIOS}/${name}.json`] = text;
    }
    return { scenarios, files };
  }

  /**
   * After the files of `forBranch` are committed: the branch has them now and is their only source.
   * A local file goes only if it parses and its text is still the one sent (the person may have
   * changed it meanwhile; a broken one stays for the person to fix or delete).
   */
  releaseSent(sent: Record<string, string>): void {
    for (const [path, text] of Object.entries(sent)) {
      const name = path.slice(AGENT_SCENARIOS.length + 1, -".json".length);
      if (!validName(name) || this.text("person", name) !== text) continue;
      if (!this.load("person", name).ok) continue;
      rmSync(this.file(name), { force: true });
    }
  }

  /** The default name for a recording started at `start`, unique among all files of the branch. */
  nextName(start: string): string {
    return defaultName(start, [...this.stems("person"), ...this.stems("agent")]);
  }
}
