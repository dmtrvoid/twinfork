// What an edit nobody has seen on the screen yet is called by: its kind and the nearest words a person reads there — found in
// the code around it, never a name of the code (edits.ts says what the edit itself wrote). The sentence is made of it in
// src/text/edit-name-words.ts. The keeper's side only: it parses with oxc-parser.
import type { EditName } from "../review/types.js";
import { escapeRe } from "../text/regex.js";
import { JSX, type Version, versionOf } from "./edit-atoms.js";
import { type Binding, childrenOf } from "./edit-names.js";
import { keepsSchema } from "./edit-schema.js";
import { STYLE_FILE } from "./edit-style.js";
import { bindingOfFunction } from "./edit-ties.js";
import type { BranchEdit, EditedFile } from "./edits.js";
import { LABELS, MARKUP_FILE, Markup, only, readable } from "./markup.js";
import { FUNCTION, isNode, JS_FILE, type Node } from "./scopes.js";

/** The branch's project as the search reads it: files the branch did not change are in it too. */
export interface Project {
  read(path: string): string | null;
  /** The files that import this one. */
  importers(path: string): readonly string[];
  /** The file a name of `path` was imported from. */
  importOf(path: string, name: string): string | undefined;
  /** The files with this word in them. */
  holding(word: string): readonly string[];
  /** The files of the project that are pages written as markup: HTML, Vue, Svelte, a server's templates. */
  pages(): readonly string[];
  /** It is code of a web app, not of the server. */
  isWeb(path: string): boolean;
  /** What the server answers by these lines: `GET /api/projects/:id`; without a method — asked by any. */
  answers(parts: BranchEdit["parts"]): readonly string[];
}

/** Steps of «who uses it» before the search gives up. */
const FAR = 4;

export function nameOfEdit(
  edit: BranchEdit,
  files: readonly EditedFile[],
  project: Project,
): EditName {
  const search = searches.get(project) ?? new Search(project);
  searches.set(project, search);
  const of = (re: RegExp) => edit.parts.filter((p) => re.test(p.file));
  if (edit.rewritten) return { kind: "rewritten", ...near(search.around(edit, files)) };
  if (edit.parts.every((p) => keepsSchema(p.file))) return { kind: "database" };
  // A page's own look is written in it.
  const styles = lookIn(edit.parts, files);
  const code = [
    ...of(JS_FILE).filter((p) => project.isWeb(p.file)),
    ...of(MARKUP_FILE).filter((p) => !styles.includes(p)),
  ];
  if (code.length) {
    const found =
      search.around(edit, files) ??
      search.asking(project.answers(edit.parts)) ??
      search.page(filesOf(edit));
    const kind = found?.how ?? "code";
    const script = code.map((p) =>
      MARKUP_FILE.test(p.file) ? { ...p, ...scriptOf(p, files) } : p,
    );
    return { kind: kind !== "action" && counts(script, files) ? "number" : kind, ...near(found) };
  }
  if (styles.length) {
    const worn = search.wearing(linesAround(styles, files), styles[0]?.file ?? "");
    return { kind: "look", ...(worn.near || worn.on ? worn : near(search.page(filesOf(edit)))) };
  }
  if (edit.parts.some((p) => /(?:^|\/)package\.json$/.test(p.file))) return { kind: "library" };
  const server = of(JS_FILE);
  if (server.length) {
    const found = search.asking(project.answers(edit.parts));
    return { kind: counts(server, files) ? "number" : "data", ...near(found) };
  }
  return { kind: "code" };
}

/** The lines count something: what their texts and comments say is not arithmetic. */
const counts = (parts: Parts, files: readonly EditedFile[]): boolean =>
  linesOf(parts, files).some((l) =>
    COUNTS.test(
      l.replace(/"[^"]*"|'[^']*'|`[^`]*`/g, '""').replace(/\/\/.*$|\/?\*.*$|<\/?[\w.]+/g, ""),
    ),
  );

const COUNTS = /\bMath\.|[\w)\]]\s*[*/%]\s*[\w(]|\breduce\(|[\w)]\s[-+]\s[\w(]/;

interface Found {
  words: string;
  /** action, text — the words are of the thing itself; code — they only stand near it. */
  how: "action" | "text" | "code";
}

const near = (f: Found | null): Pick<EditName, "near"> => (f ? { near: f.words } : {});

type Parts = BranchEdit["parts"];

const textOf = (path: string, files: readonly EditedFile[]): string =>
  files.find((f) => f.path === path)?.branch ?? "";

const linesOf = (parts: Parts, files: readonly EditedFile[]): string[] =>
  parts.flatMap((p) =>
    textOf(p.file, files)
      .split("\n")
      .slice(p.start - 1, p.end),
  );

/** The parts that are styles: of a stylesheet, of the style a page written as markup keeps in itself. */
export const lookIn = (parts: Parts, files: readonly EditedFile[]): Parts =>
  parts.filter(
    (p) =>
      STYLE_FILE.test(p.file) ||
      (MARKUP_FILE.test(p.file) &&
        only(textOf(p.file, files), "style").split("\n")[Math.max(p.start, 1) - 1]?.trim()),
  );

/**
 * The selectors a style edit stands under: of its own lines and of the rule they are in — of lines that only went, the rule
 * they went from, as base has it.
 */
export function linesAround(parts: Parts, files: readonly EditedFile[]): string[] {
  return parts.flatMap((p) => {
    const gone = p.start > p.end;
    const text = gone ? files.find((f) => f.path === p.file)?.base : textOf(p.file, files);
    const [start, end] = gone ? [p.oldStart, p.oldEnd] : [p.start, p.end];
    const lines = (text ?? "").split("\n");
    const own = lines.slice(start - 1, end).filter((l) => l.includes("{"));
    if (own.length) return own;
    for (let n = Math.max(start, 1); n > 0; n--) {
      const line = lines[n - 1] ?? "";
      if (line.includes("{")) return [line];
    }
    return [];
  });
}

const filesOf = (edit: BranchEdit): string[] => [...new Set(edit.parts.map((p) => p.file))];

/** The lines of a part that are the page's script: its markup's `-` and `*` are no arithmetic. */
function scriptOf(p: Parts[number], files: readonly EditedFile[]): { start: number; end: number } {
  const lines = only(textOf(p.file, files), "script").split("\n");
  let { start, end } = p;
  while (start <= end && !lines[start - 1]?.trim()) start++;
  while (end >= start && !lines[end - 1]?.trim()) end--;
  return { start, end };
}

/** What was read of a project serves all its edits. */
const searches = new WeakMap<Project, Search>();

class Search {
  private versions = new Map<string, Version | null>();
  private markups = new Map<string, Markup>();
  // What a node of the code says of itself, whoever asks: the search comes to one node by many ways, from every line of
  // every edit, and each answer is a walk of the whole tree under it.
  private words = new WeakMap<Node, Map<number, string | null>>();
  private drawn = new WeakMap<Node, Found | null>();
  private asked = new WeakMap<Node, Found | null>();

  private readonly project: Project;
  constructor(project: Project) {
    this.project = project;
  }

  private version(path: string, text = this.project.read(path)): Version | null {
    const known = this.versions.get(path);
    if (known !== undefined) return known;
    const page = MARKUP_FILE.test(path);
    const code = text !== null && page ? only(text, "script") : text;
    const file = { path, base: code, branch: code, hunks: [] };
    const v =
      code?.trim() && (page || JS_FILE.test(path))
        ? versionOf(file, "+", page ? `${path}.ts` : path)
        : null;
    this.versions.set(path, v);
    return v;
  }

  private markup(path: string, text = this.project.read(path) ?? ""): Markup {
    const known = this.markups.get(path) ?? new Markup(text);
    this.markups.set(path, known);
    return known;
  }

  /** The words nearest to the edit's lines: of the first of them that has any. */
  around(edit: BranchEdit, files: readonly EditedFile[]): Found | null {
    for (const p of edit.parts) {
      const page = MARKUP_FILE.test(p.file) ? this.markup(p.file, textOf(p.file, files)) : null;
      if (page && !this.inScript(p, files)) {
        const found = page.near(Math.max(p.start, 1));
        if (found) return { words: found.words, how: found.own ? "text" : "code" };
        continue;
      }
      if (!page && !JS_FILE.test(p.file)) continue;
      const v = this.version(p.file, textOf(p.file, files));
      if (!v) continue;
      // What went is looked for where it stood.
      const [from, to] = p.end >= p.start ? [p.start, p.end] : [p.start, p.start];
      for (let line = from; line <= to; line++) {
        const at = nodeAt(v, line);
        const found = at && this.near(v, at, FAR, new Set());
        if (found) return found;
      }
    }
    return null;
  }

  /** What the page written in the edit's file is called by; a component with no words — by where another one draws it. */
  page(files: readonly string[]): Found | null {
    const pages = files.filter((p) => MARKUP_FILE.test(p));
    for (const p of pages) {
      const words = this.markup(p).heading();
      if (words) return { words, how: "code" };
    }
    const seen = new Set(pages);
    let drawn = pages;
    for (let far = 0; far < FAR && drawn.length; far++) {
      const next: string[] = [];
      for (const p of drawn) {
        const name = nameOf(p);
        for (const other of this.project.pages()) {
          if (seen.has(other) || !this.project.read(other)?.match(drawsIt(name))) continue;
          const words = this.markup(other).around(name);
          if (words) return { words, how: "code" };
          seen.add(other);
          next.push(other);
        }
      }
      drawn = next;
    }
    return null;
  }

  private inScript(p: Parts[number], files: readonly EditedFile[]): boolean {
    const { start, end } = scriptOf(p, files);
    return start <= end;
  }

  /** The words nearest to a node: of the element it is in, of the one that calls it, of the one that reads it. */
  private near(v: Version, node: Node, left: number, seen: Set<Node>): Found | null {
    if (left < 0 || seen.has(node)) return null;
    seen.add(node);
    let action = false;
    let own = true;
    let fn: Node | null = null;
    let statement: Node | null = null;
    const declared =
      /^Export/.test(node.type) && isNode(node.declaration) ? node.declaration : node;
    for (let at: Node | undefined = declared; at; at = v.parents.get(at)) {
      if (at.type === "JSXAttribute") {
        const name = isNode(at.name) ? String(at.name.name) : "";
        if (/^on[A-Z]/.test(name)) action = true;
      }
      if (JSX.test(at.type)) {
        const words = action ? this.pressed(v, at) : this.wordsIn(v, at);
        if (words) return { words, how: action ? "action" : own ? "text" : "code" };
        own = false;
      }
      if (!statement && /^(?:VariableDeclaration|ExpressionStatement)$/.test(at.type))
        statement = at;
      if (FUNCTION.has(at.type)) {
        fn = at;
        if (!action) break;
      }
    }
    // What the line declares is read somewhere: there.
    if (statement) {
      const names = v.names.bindings.filter(
        (b) =>
          b.kind !== "param" &&
          b.at.start >= (statement as Node).start &&
          b.at.end <= (statement as Node).end,
      );
      const read = this.readBy(v, names, left, seen);
      if (read) return read;
    }
    const asked = this.foundById(v, [node, statement]);
    if (asked) return asked;
    if (!fn) return null;
    const declarations = new Map(v.names.bindings.map((b) => [b.at, b]));
    const b = bindingOfFunction(v, fn, declarations);
    const drawn = this.drawnBy(v, fn);
    if (drawn) return drawn;
    if (!b) {
      const up = v.parents.get(fn);
      return up ? this.near(v, up, left - 1, seen) : null;
    }
    // A component is called by its own heading; any other function by who calls it.
    if (/^[A-Z]/.test(b.name)) {
      const words = this.wordsIn(v, fn);
      if (words) return { words, how: "code" };
    }
    return this.readBy(v, [b], left, seen);
  }

  /** A script finds an element of a page by its id: the words of the first one these lines ask for. */
  private foundById(v: Version, nodes: ReadonlyArray<Node | null>): Found | null {
    for (const at of nodes) {
      const found = at && kept(this.asked, at, () => this.idAskedIn(v, at));
      if (found) return found;
    }
    return null;
  }

  private idAskedIn(v: Version, root: Node): Found | null {
    const pages = MARKUP_FILE.test(v.path) ? [v.path] : this.pagesNear(v.path);
    if (!pages.length) return null;
    let words: string | null = null;
    find(root, (n) => {
      const asked =
        n.type === "CallExpression" &&
        /^(?:getElementById|querySelector(?:All)?)$/.test(String(calledIn(n)?.name ?? "")) &&
        (n.arguments as Node[])[0];
      const id = asked && asked.type === "Literal" ? String(asked.value) : "";
      if (/^#?[\w-]+$/.test(id))
        for (const page of pages)
          words ??= this.markup(page).worn("id", id.replace(/^#/, ""))?.words ?? null;
      return words !== null;
    });
    return words && { words, how: "code" };
  }

  /** The project's pages, those of the same folders as this file first: another site of the repository has its own `.status`. */
  private pagesNear(path: string): readonly string[] {
    const folders = path.split("/").slice(0, -1);
    const shared = (other: string) => {
      const steps = other.split("/");
      const apart = folders.findIndex((f, i) => f !== steps[i]);
      return apart < 0 ? folders.length : apart;
    };
    return [...this.project.pages()].sort((a, b) => shared(b) - shared(a));
  }

  /** A server's function that draws a template by its name: the words of that page. */
  private drawnBy(v: Version, fn: Node): Found | null {
    return kept(this.drawn, fn, () => this.templateIn(v, fn));
  }

  private templateIn(v: Version, fn: Node): Found | null {
    let words: string | null = null;
    find(fn, (n) => {
      if (n.type !== "CallExpression") return false;
      if (!/^(?:render\w*|view)$/.test(String(calledIn(n)?.name ?? ""))) return false;
      // `res.status(404).render(…)`: what went wrong, not what the function is for.
      if (find(n.callee as Node, (c) => c.type === "Literal" && Number(c.value) >= 400))
        return false;
      for (const a of n.arguments as Node[]) {
        const name = a.type === "Literal" && typeof a.value === "string" ? a.value : "";
        const own = new RegExp(`(?:^|/)${escapeRe(name)}(?:\\.\\w+)?$`);
        const page =
          name &&
          this.pagesNear(v.path).find((p) => own.test(p.replace(/\.\w+$/, "")) || own.test(p));
        if (page) words = this.markup(page).heading();
      }
      return words !== null;
    });
    return words && { words, how: "code" };
  }

  /** The element of a page's markup that reads a name of its script, or of a module the script takes it from. */
  private shownIn(v: Version, names: readonly Binding[]): Found | null {
    const from = new RegExp(`from\\s*["'][^"']*/${escapeRe(nameOf(v.path))}(?:\\.\\w+)?["']`);
    for (const b of names) {
      const shared = new RegExp(`\\blocals\\.${escapeRe(b.name)}\\b`).test(v.text);
      const pages = MARKUP_FILE.test(v.path)
        ? [v.path]
        : b.exported || shared
          ? this.project
              .pages()
              .filter((p) => (shared ? !this.version(p) : from.test(this.project.read(p) ?? "")))
          : [];
      for (const page of pages) {
        const found = this.markup(page).reading(b.name);
        if (found) return { words: found.words, how: found.action ? "action" : "code" };
      }
      // Read by the page's script alone: somewhere on that page.
      const somewhere = MARKUP_FILE.test(v.path) || shared ? null : this.page(pages);
      if (somewhere) return somewhere;
    }
    return null;
  }

  private readBy(
    v: Version,
    names: readonly Binding[],
    left: number,
    seen: Set<Node>,
  ): Found | null {
    const onPage = (r: Node): boolean => {
      for (let at = v.parents.get(r); at && !FUNCTION.has(at.type); at = v.parents.get(at))
        if (JSX.test(at.type)) return true;
      return false;
    };
    const shown = this.shownIn(v, names);
    if (shown) return shown;
    // An element that reads it says more than a statement that does.
    for (const b of names)
      for (const r of [...b.refs].sort((a, z) => Number(onPage(z)) - Number(onPage(a)))) {
        const found = this.near(v, r, left - 1, seen);
        if (found) return found;
      }
    for (const b of names) {
      if (!b.exported) continue;
      for (const path of this.project.importers(v.path)) {
        const other = this.version(path);
        const here = other?.names.bindings.find(
          (x) => x.from?.name === b.exported && this.project.importOf(path, x.name) === v.path,
        );
        if (!other || !here) continue;
        for (const r of here.refs) {
          const found = this.near(other, r, left - 1, seen);
          if (found) return found;
        }
      }
    }
    return null;
  }

  /** The button a form is sent by, or the words of the element pressed. */
  private pressed(v: Version, element: Node): string | null {
    const button = tagOf(element) === "form" ? find(element, (n) => tagOf(n) === "button") : null;
    return (button && this.wordsIn(v, button)) ?? this.wordsIn(v, element);
  }

  /** The first words of an element: its own, a label, its heading; of a component — those of its own file. */
  private wordsIn(v: Version, root: Node, deep = 2): string | null {
    const known = kept(this.words, root, () => new Map<number, string | null>());
    const was = known.get(deep);
    if (was !== undefined) return was;
    const words = this.readWords(v, root, deep);
    known.set(deep, words);
    return words;
  }

  private readWords(v: Version, root: Node, deep: number): string | null {
    const heading = find(root, (n) => /^h[1-6]$/.test(tagOf(n)));
    const own = (heading && firstText(heading)) ?? firstText(root);
    if (own || deep === 0) return own;
    const component = find(root, (n) => /^[A-Z]/.test(tagOf(n)));
    const b = v.names.bindings.find((x) => x.kind === "import" && x.name === tagOf(component));
    const path = b?.from && this.project.importOf(v.path, b.name);
    const other = path ? this.version(path) : null;
    const top = other?.units[0] && other.parents.get(other.units[0].node);
    return other && top ? this.wordsIn(other, top, deep - 1) : null;
  }

  /** The words of the screen that asks the server for one of these addresses. */
  asking(requests: readonly string[]): Found | null {
    const all = requests.map((r) => {
      const [, method, address = ""] = /^(?:([A-Z]+) )?(.*)$/.exec(r) ?? [];
      return { method, address };
    });
    // What the server sends is read by who asks for it: a button that writes to one of its addresses is another matter.
    const reads = all.filter((r) => r.method === "GET");
    for (const { method, address } of reads.length ? reads : all) {
      const parts = address.split("/").filter(Boolean);
      const steps = parts.filter((p) => !PARAM.test(p));
      const last = steps.at(-1);
      if (!last) continue;
      const each = PARAM.test(parts.at(-1) ?? "");
      let asked = false;
      for (const path of this.project.holding(last)) {
        const v = this.version(path);
        const asks =
          v &&
          find(v.program, (n) => isAddress(v, n, steps, each) && (!method || asksBy(v, n, method)));
        const found = v && asks ? this.near(v, asks, FAR, new Set()) : null;
        if (found) return found;
        asked ||= !!asks;
      }
      for (const page of this.project.pages()) {
        const words = this.markup(page).asking(steps);
        if (words) return { words, how: "action" };
      }
      // Asked for, and no words of a screen stand by it: those by another address would name the edit by a part of it.
      if (asked) return null;
    }
    return null;
  }

  /** Whose look it is: the words of the first element that wears a class of these selectors. */
  wearing(selectors: readonly string[], of: string): Pick<EditName, "near" | "on"> {
    for (const name of classesIn(selectors))
      for (const path of this.project.holding(name)) {
        const v = this.version(path);
        const worn = v?.units.find(
          (u) => u.node.type === "JSXElement" && classOf(v, u.node).includes(name),
        );
        for (let at = worn?.node; v && at && !FUNCTION.has(at.type); at = v.parents.get(at)) {
          const words = JSX.test(at.type) ? this.wordsIn(v, at) : null;
          if (words) return { near: words };
        }
      }
    const ids = selectors.flatMap((s) =>
      [...(s.split("{")[0] ?? "").matchAll(/#([A-Za-z_-][\w-]*)/g)].map((m) => m[1] ?? ""),
    );
    for (const [by, names] of [
      ["class", classesIn(selectors)],
      ["id", ids],
    ] as const)
      for (const name of names) {
        const worn = this.pagesNear(of).flatMap((p) => this.markup(p).worn(by, name) ?? []);
        const nearest = worn.sort((a, b) => a.far - b.far)[0];
        if (nearest) return { near: nearest.words };
      }
    for (const s of selectors)
      for (const tag of s.match(/(?<![\w.#:-])[a-z][a-z0-9]*(?![\w-]*\()/g) ?? [])
        if (TAGS[tag]) return { on: TAGS[tag] };
    return {};
  }
}

/** What is kept of a node, made as it is first asked for. */
function kept<T>(of: WeakMap<Node, T>, node: Node, make: () => T): T {
  const known = of.get(node);
  if (known !== undefined) return known;
  const made = make();
  of.set(node, made);
  return made;
}

/** The classes these selectors name, each once. */
export const classesIn = (selectors: readonly string[]): string[] => [
  ...new Set(
    selectors.flatMap((s) => [...s.matchAll(/\.([A-Za-z_-][\w-]*)/g)].map((m) => m[1] ?? "")),
  ),
];

/** What a person calls an element a style names by its tag. */
const TAGS: Record<string, string> = {
  a: "links",
  button: "buttons",
  input: "fields",
  select: "fields",
  textarea: "fields",
  table: "tables",
  th: "tables",
  td: "tables",
  h1: "headings",
  h2: "headings",
  h3: "headings",
  ul: "lists",
  li: "lists",
  body: "every page",
  html: "every page",
};

/** The file's own name: of a component, of a template. */
const nameOf = (path: string): string => (path.split("/").pop() ?? "").replace(/\.\w+$/, "");

/** `<BarChart` and `<bar-chart`: a component is drawn by either. */
const drawsIt = (name: string): RegExp =>
  new RegExp(`<${escapeRe(name).replace(/(?<=[a-z0-9])(?=[A-Z])/g, "-?")}(?![\\w-])`, "i");

/** The name a call is made by: of the function, or of the method. */
const calledIn = (call: Node): Node | null => {
  const by = isNode(call.callee) ? call.callee : null;
  return by?.type === "MemberExpression" && isNode(by.property) ? by.property : by;
};

const tagOf = (n: Node | null): string => {
  const open = n?.type === "JSXElement" ? (n.openingElement as Node) : null;
  return open && isNode(open.name) ? String(open.name.name ?? "") : "";
};

const classOf = (v: Version, element: Node): string[] => {
  const open = element.openingElement as Node;
  const own = (open.attributes as Node[]).find(
    (a) => a.type === "JSXAttribute" && /^class(?:Name)?$/.test(String((a.name as Node).name)),
  );
  return own ? (v.text.slice(own.start, own.end).match(/[\w-]+/g) ?? []) : [];
};

/** The first node of the tree that fits, in the order of the text. */
function find(root: Node, fits: (n: Node) => boolean): Node | null {
  if (fits(root)) return root;
  for (const [, c] of childrenOf(root)) {
    const found = find(c, fits);
    if (found) return found;
  }
  return null;
}

/** The first text a person reads in the tree: between tags, else in a label. */
function firstText(root: Node): string | null {
  let label: string | null = null;
  let text: string | null = null;
  find(root, (n) => {
    if (n.type === "JSXText") text = readable(n.value);
    else if (n.type === "JSXAttribute" && !label && isNode(n.value) && n.value.type === "Literal") {
      if (LABELS.includes(String((n.name as Node).name))) label = readable(n.value.value);
    }
    return text !== null;
  });
  return text ?? label;
}

/** A step of an address that stands for a value: `:id`, `[id]`, `{id}`, `*`. */
const PARAM = /^[:[{*]/;

/** A call that asks by this method: `api.post(…)`, `{ method: "POST" }`; one that says none asks by GET. */
function asksBy(v: Version, n: Node, method: string): boolean {
  for (let at = v.parents.get(n); at && !FUNCTION.has(at.type); at = v.parents.get(at)) {
    if (at.type === "ObjectExpression") {
      const said = (at.properties as Node[]).find(
        (p) => p.type === "Property" && (p.key as Node).name === "method",
      )?.value as Node | undefined;
      // Computed: it is one of several, a read is not among them.
      if (said) return said.type === "Literal" ? said.value === method : method !== "GET";
    }
    if (at.type !== "CallExpression") continue;
    const by = String(((at.callee as Node).property as Node | undefined)?.name ?? "").toUpperCase();
    if (/^(?:GET|POST|PUT|PATCH|DELETE)$/.test(by)) return by === method;
    const given = (at.arguments as Node[]).find((a) => a.type === "ObjectExpression");
    const said =
      given && /\bmethod:\s*(?:["'`](\w+)|\S)/.exec(v.text.slice(given.start, given.end));
    if (said) return said[1] ? said[1].toUpperCase() === method : method !== "GET";
  }
  return method === "GET";
}

/** A text that is an address with these steps, in their order, the last of them last; `each` — a value stands after it. */
function isAddress(v: Version, n: Node, steps: readonly string[], each: boolean): boolean {
  if (n.type !== "Literal" && n.type !== "TemplateLiteral") return false;
  const said = v.text.slice(n.start + 1, n.end - 1).replace(/\$\{[^}]*\}/g, "*");
  const own = (said.split(/[?#]/)[0] ?? "")
    .split("/")
    .map((p) => p.replace(/\*+$/, (m) => (m === p ? m : "")));
  const named = own.filter((p) => p && p !== "*" && !p.includes(":"));
  // `/items/${id}` is not asked for as «/items», nor the list as an item; a slash at the end may be either (`"/items/" + id`).
  const value = own.filter(Boolean).at(-1) === "*";
  if (value ? !each : each && own.at(-1) !== "") return false;
  return said.includes("/") && named.join("/").endsWith(steps.join("/"));
}

/** The outermost node that starts on the line, else the innermost around it. */
function nodeAt(v: Version, line: number): Node | null {
  const starts = v.units.find((u) => u.from === line);
  if (starts) return starts.node;
  const around = v.units.filter((u) => u.from <= line && u.to >= line);
  return around.at(-1)?.node ?? null;
}
