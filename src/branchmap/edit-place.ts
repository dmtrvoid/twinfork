// Where the changed lines of a JS or TS file stand —
// the body of a component or a function, a function inside it, under a condition, in the condition itself, after an early
// return, in the handler of a route. What the code says, not what ran: nothing is executed or traced. A pure leaf on the
// parsed text (oxc-parser, as scopes.ts) — the keeper's side only: link.ts is built into the portal and gets the result as
// data. What cannot be told from the file alone is `unknown` or `inner`, never a guess:
// - a file that is no JS or TS (Vue, Svelte, CSS), does not parse, or is deleted — `unknown`;
// - a function no line here says the caller of (passed as `save={save}`, returned, given to a library) — `inner`;
// - an exported function, a method of a class, a function of a module's object — the body of that function (`function`):
//   who calls it stands in other files.
// Lines that hold nothing to run (comments, types, closing brackets, a re-indent) are in no place.

import { isWritingMethod } from "../http-shape/pairing.js";
import type { Condition, Where } from "../review/types.js";
import { type Binding, declared, type Names, namesOf } from "./edit-names.js";
import {
  changedRanges,
  type Edit,
  type File,
  hasDirective,
  isCall,
  list,
  node,
  nodesIn,
  read,
  source,
  unwrapped,
} from "./parsed-edit.js";
import {
  decoratedRoute,
  METHODS,
  nextRoute,
  type Route,
  routeAround,
  routeOf,
  USES_READ,
} from "./route-calls.js";
import { FUNCTION, inside, isNode, JS_FILE, type Node, nameOf, WRAPPER } from "./scopes.js";

// The words of a place (`Where`, `Condition`) live with the review's subjects (review/types.ts): the review keeps them
// (`FileSubject.place`) and branchmap already reads review — the other way would be a cycle (scripts/import-graph.test.ts).
export type { Condition, Where };

export interface EditPlace {
  /** The changed lines of the branch's file there; of a pure deletion, the line it stood before. */
  lines: number[];
  where: Where;
  /** The innermost function with a name, out to what runs the code: «save» of a handler, the component of a body. */
  fn: string | null;
  /** The innermost condition the code runs under. */
  under: Condition | null;
  /** The edit is in the condition itself. */
  test: Condition | null;
  /** An earlier line of the same body may have left it: «if (!user)» of `if (!user) return`. */
  exit: string | null;
}

/**
 * Why the lines of a place may not have run as the page opened: after an action (`handler`: a listener, a server's POST, PUT,
 * PATCH, DELETE, an action), in a function whose time is not told (`inner`, a timer), under `if`, `catch`, `case` (`branch`),
 * under `&&` or a ternary (`inline`), under `??` or `||` (`fallback`); the edit is in a condition (`test`) or after an early
 * return — in a server's route (`route-exit`), elsewhere (`exit`).
 */
export type AskReason =
  | "handler"
  | "inner"
  | "branch"
  | "inline"
  | "fallback"
  | "test"
  | "route-exit"
  | "exit";

const REASON_OF: Record<Condition["kind"], AskReason> = {
  if: "branch",
  catch: "branch",
  case: "branch",
  and: "inline",
  ternary: "inline",
  fallback: "fallback",
};

/** Every reason of a place. The body of a component, of GET, an effect, the module — none. */
export function reasonsOf(p: EditPlace): AskReason[] {
  const out: AskReason[] = [];
  const w = p.where.kind;
  if (w === "handler" || w === "action" || mutates(p.where)) out.push("handler");
  if (w === "inner" || w === "timer") out.push("inner");
  if (p.under) out.push(REASON_OF[p.under.kind]);
  if (p.test) out.push("test");
  if (p.exit !== null) out.push(w === "route" ? "route-exit" : "exit");
  return out;
}

/**
 * The reasons that ask for a press: «After an early return» asks in a server's route
 * only; elsewhere (`if (loading) return …` of a component) it does not.
 */
const ASKS: readonly AskReason[] = [
  "handler",
  "inner",
  "branch",
  "inline",
  "fallback",
  "test",
  "route-exit",
];

/** The place asks for «Looked, accept» until an item shows it. */
export const askPlace = (p: EditPlace): boolean => reasonsOf(p).some((r) => ASKS.includes(r));

/**
 * Where the changed lines of `edit` stand in the branch's `text` of it, in the order of the lines; lines of one place are
 * one. Empty — the edit holds nothing that runs.
 */
export function editPlaces(text: string, edit: Edit): EditPlace[] {
  const unknown = (): EditPlace[] => {
    const lines = edit.hunks.flatMap((h) =>
      Array.from({ length: Math.max(1, h.lines) }, (_, i) => Math.max(1, h.start) + i),
    );
    return [{ lines, where: { kind: "unknown" }, fn: null, under: null, test: null, exit: null }];
  };
  if (!JS_FILE.test(edit.path) || edit.status === "deleted") return unknown();
  const file = read(edit.path, text);
  if (!file) return unknown();
  const out = new Map<string, EditPlace>();
  for (const range of changedRanges(file, edit)) {
    for (const node of nodesIn(file, range)) {
      const place = placeOf(file, node);
      const key = JSON.stringify(place);
      const known = out.get(key);
      if (!known) out.set(key, { lines: [range.line], ...place });
      else if (!known.lines.includes(range.line)) known.lines.push(range.line);
    }
  }
  return [...out.values()].sort((a, b) => (a.lines[0] ?? 0) - (b.lines[0] ?? 0));
}

// ---------- The place of a node ----------

type Place = Omit<EditPlace, "lines">;
/** When a function runs: along with the code around it, or at a place of its own. */
type Runs = { inline: true; under?: Condition } | { inline?: never; place: Place };

const at = (where: Where): Place => ({ where, fn: null, under: null, test: null, exit: null });

/**
 * The place of a node: out to the nearest function that does not run along with the code around it. Conditions are those
 * inside that function: of a handler's `if`, not of the `&&` its button is drawn under.
 */
function placeOf(file: File, start: Node): Place {
  const found = at({ kind: "module" });
  found.test = ownTest(file, start);
  let child = start;
  for (;;) {
    if (FUNCTION.has(child.type)) {
      found.fn ??= functionName(file, child);
      const use = runsOf(file, child);
      if (!use.inline) return within(found, notSooner(file, child, use.place));
      found.under ??= use.under ?? null;
    }
    const parent = file.parents.get(child);
    if (!parent) return found;
    const c = condition(file, parent, child);
    if (c?.test) {
      // What stands in a condition is the condition, whatever `&&` it is written with.
      found.test = c.test;
      found.under = null;
      found.exit = null;
    } else found.under ??= c?.under ?? null;
    found.exit ??= exitBefore(file, parent, child);
    const after = givenAs(file, parent, child);
    if (after) return within(found, at(after));
    child = parent;
  }
}

/** A function whose time is not told runs no sooner than what it is made in: a callback of a POST's handler is the POST's. */
function notSooner(file: File, f: Node, place: Place): Place {
  const parent = file.parents.get(f);
  if (place.where.kind !== "inner" || !parent) return place;
  const outer = placeOf(file, parent);
  return lateness(outer) === LATE ? { ...place, where: outer.where } : place;
}

/** A place inside a function that has a place of its own: its own conditions first. */
const within = (p: Place, outer: Place): Place => ({
  where: outer.where,
  fn: p.fn ?? outer.fn,
  under: p.under ?? outer.under,
  test: p.test,
  exit: p.exit ?? outer.exit,
});

/** An edit that is no function, but is given to run later: the value of an `onX` prop, an argument of a route. */
function givenAs(file: File, parent: Node, child: Node): Where | null {
  if (parent.type === "JSXAttribute" && child === parent.value) {
    const event = jsxEvent(parent);
    const value = node(child.expression);
    return event && child.type === "JSXExpressionContainer" && value?.type !== "Literal"
      ? { kind: "handler", event }
      : null;
  }
  if (isCall(parent) && child !== parent.callee) return routeWhere(routeOf(file, parent));
  return null;
}

const routeWhere = (r: Route | null): Where | null => (r ? { kind: "route", ...r } : null);

// ---------- Conditions ----------

const OF_SIGN: Record<string, Condition["kind"]> = {
  "&&": "and",
  "||": "fallback",
  "??": "fallback",
};

const said = (file: File, n: unknown) => source(file, n as Node);
const ifOf = (file: File, n: Node): Condition => ({
  kind: "if",
  text: `if (${said(file, n.test)})`,
});
const ternaryOf = (file: File, n: Node): Condition => ({
  kind: "ternary",
  text: `${said(file, n.test)} ?`,
});
/** `a &&`, `a ??=`. */
const signOf = (file: File, n: Node): Condition => ({
  kind: OF_SIGN[String(n.operator).replace("=", "")] ?? "fallback",
  text: `${said(file, n.left)} ${n.operator}`,
});

/** An edit of a condition's own sign or word: `&&` → `||`, `if` → `while`. */
function ownTest(file: File, n: Node): Condition | null {
  if (n.type === "LogicalExpression") return signOf(file, n);
  if (n.type === "IfStatement") return ifOf(file, n);
  return n.type === "ConditionalExpression" ? ternaryOf(file, n) : null;
}

/** What `parent` makes of `child`: the condition itself, or what runs under it. A loop's body is not one, as `.map`'s. */
function condition(
  file: File,
  parent: Node,
  child: Node,
): { test?: Condition; under?: Condition } | null {
  switch (parent.type) {
    case "IfStatement": {
      const c = ifOf(file, parent);
      if (child === parent.test) return { test: c };
      return { under: child === parent.alternate ? { ...c, text: `else of ${c.text}` } : c };
    }
    case "ConditionalExpression": {
      const c = ternaryOf(file, parent);
      if (child === parent.test) return { test: c };
      return { under: child === parent.alternate ? { ...c, text: `${c.text} … :` } : c };
    }
    case "LogicalExpression": {
      if (child === parent.right) return { under: signOf(file, parent) };
      // Of `a ?? b` and `a || b` the left is the value itself; of `a && b` it says whether `b` runs.
      return parent.operator === "&&" ? { test: signOf(file, parent) } : null;
    }
    case "AssignmentExpression":
      return child === parent.right && /^(?:&&|\|\||\?\?)=$/.test(String(parent.operator))
        ? { under: signOf(file, parent) }
        : null;
    case "SwitchStatement":
      return child === parent.discriminant
        ? { test: { kind: "case", text: `switch (${said(file, child)})` } }
        : null;
    case "SwitchCase": {
      const c: Condition = {
        kind: "case",
        text: parent.test ? `case ${said(file, parent.test)}` : "default",
      };
      return child === parent.test ? { test: c } : { under: c };
    }
    case "CatchClause":
      return child === parent.body ? { under: { kind: "catch", text: "catch" } } : null;
    default:
      return null;
  }
}

/** Calls that leave the body: Koa's and Hono's `ctx.throw`, Next's and its kin's by name. */
const LEAVES = new Set(["notFound", "redirect", "permanentRedirect", "forbidden", "unauthorized"]);

/** The statements `child` stands after in the body `parent` is, the nearest first. */
function statementsBefore(parent: Node, child: Node): Node[] {
  const body = /^(?:BlockStatement|Program|StaticBlock)$/.test(parent.type)
    ? parent.body
    : parent.type === "SwitchCase"
      ? parent.consequent
      : null;
  const statements = list(body);
  return statements.slice(0, Math.max(0, statements.indexOf(child))).reverse();
}

/** The nearest earlier statement beside `child` that may leave its body: «if (!user)». */
function exitBefore(file: File, parent: Node, child: Node): string | null {
  for (const s of statementsBefore(parent, child)) {
    if (s.type === "ReturnStatement" || s.type === "ThrowStatement" || !mayLeave(s)) continue;
    return s.type === "IfStatement" ? ifOf(file, s).text : source(file, s);
  }
  return null;
}

const LEAVING = new WeakMap<Node, boolean>();

function mayLeave(s: Node): boolean {
  const known = LEAVING.get(s);
  if (known !== undefined) return known;
  const out = leaves(s);
  LEAVING.set(s, out);
  return out;
}

/**
 * A statement may end the body it stands in: `return`, `throw`, a loop's `continue` and `break`, `notFound()`; not `throws` —
 * by throwing aside: what threw drew nothing.
 */
function leaves(n: Node, loop = false, breaks = false, throws = true): boolean {
  if (FUNCTION.has(n.type) || /Class(?:Declaration|Expression)$/.test(n.type)) return false;
  if (n.type === "ReturnStatement") return true;
  if (!throws && /^(?:Throw|Expression)Statement$/.test(n.type)) return false;
  if (n.type === "ThrowStatement") return true;
  if (n.type === "ContinueStatement") return !loop;
  if (n.type === "BreakStatement") return !loop && !breaks;
  if (n.type === "ExpressionStatement") {
    const e = unwrapped(node(n.expression));
    if (e?.type !== "CallExpression") return false;
    const callee = e.callee as Node;
    return callee.type === "Identifier"
      ? LEAVES.has(String(callee.name))
      : callee.type === "MemberExpression" && nameOf(callee, callee.computed) === "throw";
  }
  if (!/Statement$|^CatchClause$|^SwitchCase$/.test(n.type)) return false;
  const inLoop = loop || /^(?:For|While|DoWhile)/.test(n.type);
  const inSwitch = breaks || n.type === "SwitchStatement";
  return Object.entries(n).some(
    ([k, v]) =>
      k !== "test" &&
      (list(v).length ? list(v) : node(v) ? [v as Node] : []).some((c) =>
        leaves(c, inLoop, inSwitch, throws),
      ),
  );
}

// ---------- What runs a function ----------

/** Callbacks a method runs on the spot: the elements of a list, a string's matches. */
const ON_THE_SPOT =
  /^(?:map|flatMap|filter|forEach|reduce|reduceRight|some|every|find|findIndex|findLast|findLastIndex|sort|toSorted|from|replace|replaceAll|then|catch|finally|groupBy|fromEntries)$/;
/** Hooks and functions that run what they are given along with the body. */
const ALONG =
  /^(?:useMemo|useState|startTransition|flushSync|batch|untrack|computed|createMemo|createSignal|Promise)$/;
/** Those that run it right after, with no action. */
const AFTER_DRAWING =
  /^(?:useEffect|useLayoutEffect|useInsertionEffect|onMount|onMounted|createEffect|watchEffect|requestAnimationFrame|requestIdleCallback|queueMicrotask|setImmediate|nextTick|afterUpdate)$/;
const DELAYS = /^(?:setTimeout|setInterval)$/;
/** Those that give the function back: it runs where the name they are assigned to is used. */
const NAMES_IT =
  /^(?:useCallback|useEvent|useEffectEvent|memo|forwardRef|lazy|cache|debounce|throttle|observer)$/;
const LISTENS = /^(?:addEventListener|addListener|on|once)$/;
/** Events of a page that opens. */
const OPENS = /^(?:DOMContentLoaded|load|pageshow|readystatechange|ready)$/;
/** Props that are functions run as the element is drawn. */
const DRAWS = /^(?:render[A-Z]?\w*|children|fallback)$/;
const EVENT_PROP = /^on[A-Z]/;

/** `onClick` of `<b onClick={…}>`, Solid's `on:click`; a form's `action={fn}` runs as it is sent. */
export function jsxEvent(attribute: Node): string | null {
  const id = attribute.name as Node;
  if (id.type === "JSXNamespacedName")
    return (id.namespace as Node).name === "on" ? `on:${(id.name as Node).name}` : null;
  const name = String(id.name);
  return EVENT_PROP.test(name) || name === "action" || name === "formAction" ? name : null;
}

/** The function's own name, or of what it is assigned to; null — it has none. */
function functionName(file: File, f: Node): string | null {
  const own = nameOf(f.id);
  if (own) return own;
  const holder = heldBy(file, f);
  const p = file.parents.get(holder);
  if (!p) return null;
  if (p.type === "VariableDeclarator") return nameOf(p.id) ?? null;
  if (/^(?:Property|MethodDefinition|PropertyDefinition)$/.test(p.type))
    return nameOf(p.key, p.computed) ?? null;
  if (p.type === "AssignmentExpression") return nameOf(p.left) ?? null;
  return null;
}

/** The outermost expression that is the function itself: `(…)`, `… as T`, `useCallback(…)`, `memo(forwardRef(…))`. */
const heldBy = (file: File, f: Node): Node => holderOf(file, f, () => false).holder;

/** The same, and what it is given to; `wraps` — other calls whose result is the function too. */
export function holderOf(
  file: File,
  f: Node,
  wraps: (call: Node) => boolean,
): { holder: Node; parent: Node | undefined } {
  let holder = f;
  for (;;) {
    const parent = file.parents.get(holder);
    const around =
      !!parent &&
      (WRAPPER.has(parent.type) ||
        (isCall(parent) &&
          parent.callee !== holder &&
          (NAMES_IT.test(calledName(parent) ?? "") || wraps(parent))));
    if (!around) return { holder, parent };
    holder = parent;
  }
}

/** A plain name a call is of, or a member of React's, the window's: `useMemo`, `React.useMemo`, `window.setTimeout`. */
function calledName(call: Node): string | null {
  const callee = call.callee as Node;
  if (callee.type === "Identifier") return String(callee.name);
  if (callee.type !== "MemberExpression") return null;
  const object = nameOf(callee.object);
  return object && /^(?:React|window|globalThis|self|process)$/.test(object)
    ? (nameOf(callee, callee.computed) ?? null)
    : null;
}

const RUNS = new WeakMap<Node, Runs>();

function runsOf(file: File, f: Node): Runs {
  const known = RUNS.get(f);
  if (known) return known;
  // While it is being told (functions that call each other): nothing says what calls it.
  RUNS.set(f, { place: at({ kind: "inner", of: null }) });
  const use = told(file, f);
  RUNS.set(f, use);
  return use;
}

function told(file: File, f: Node): Runs {
  const name = functionName(file, f);
  const top = isTop(file, f);
  const special = top ? serverSide(file, f, name) : null;
  if (special) return { place: at(special) };
  if (hasDirective(node(f.body), "use server")) return { place: at({ kind: "action", name }) };
  const route = routeWhere(routeAround(file, f));
  if (route) return { place: at(route) };
  const body = (): Runs => ({ place: at({ kind: "function", name }) });
  const inner = (of: string | null = null): Runs =>
    top && name ? body() : { place: at({ kind: "inner", of }) };

  const holder = heldBy(file, f);
  const p = file.parents.get(holder);
  if (!p || f.type === "FunctionDeclaration") return byName(file, f, f, name, top, inner());
  if (p.type === "ExportDefaultDeclaration") return body();
  if (p.type === "VariableDeclarator" || (p.type === "AssignmentExpression" && isName(p.left)))
    return byName(file, f, p, name, top, inner());
  const given = whenGiven(file, p, holder);
  if (given) return given;
  if (isCall(p)) {
    // `const X = wrap(function () {…})` at the top level: the body of X, as scopes.ts names it.
    const d = file.parents.get(p);
    if (top && calledName(p) && d?.type === "VariableDeclarator")
      return { place: at({ kind: "function", name: nameOf(d.id) ?? null }) };
    if (top && calledName(p) && d?.type === "ExportDefaultDeclaration") return body();
    return { place: at({ kind: "inner", of: calleeName(p) }) };
  }
  return inner();
}

const isName = (n: unknown): boolean => node(n)?.type === "Identifier";

/** The name of what is called, a method's too: «transaction» of `db.transaction(…)`. */
const calleeName = (call: Node): string | null => {
  const callee = call.callee as Node;
  return nameOf(callee, callee.computed) ?? null;
};

/** No function around it but those that run along with the module. */
function isTop(file: File, f: Node): boolean {
  for (let p = file.parents.get(f); p; p = file.parents.get(p))
    if (FUNCTION.has(p.type) && !runsOf(file, p).inline) return false;
  return true;
}

/** When a function given to `p` as it is (or by its name) runs; null — not told by that. */
function whenGiven(file: File, p: Node, given: Node): Runs | null {
  const place = (where: Where): Runs => ({ place: at(where) });
  if (isCall(p)) return given === p.callee ? { inline: true } : whenPassed(file, p, given);
  if (p.type === "JSXExpressionContainer") {
    const holder = file.parents.get(p);
    // A function as the child of an element: it draws what is inside.
    if (holder?.type !== "JSXAttribute") return { inline: true };
    const event = jsxEvent(holder);
    if (event) return place({ kind: "handler", event });
    const name = String((holder.name as Node).name);
    if (DRAWS.test(name)) return { inline: true };
    return name === "ref" ? place({ kind: "effect", of: "ref" }) : null;
  }
  if (p.type === "Property" && given === p.value) {
    const key = nameOf(p.key, p.computed) ?? "";
    if (EVENT_PROP.test(key)) return place({ kind: "handler", event: key });
    // A list's column, drawn with it: `{ key: "id", render: (row) => <b>{row.id}</b> }`.
    return /^render(?:[A-Z]|$)/.test(key) && functionAround(file, p) ? { inline: true } : null;
  }
  if (p.type === "AssignmentExpression" && given === p.right) {
    const left = nameOf(p.left) ?? "";
    if (node(p.left)?.type !== "MemberExpression" || !/^on[a-z]+$/.test(left)) return null;
    return place(heard(left.slice(2), left));
  }
  return null;
}

/** `setPage` of `const [page, setPage] = useState(0)`: its updater runs with the call. */
const isSetter = (file: File, call: Node, name: string): boolean =>
  (file.names.get(name) ?? []).slice(0, USES_READ).some((id) => {
    const pattern = file.parents.get(id);
    const made = pattern?.type === "ArrayPattern" ? file.parents.get(pattern) : null;
    const init = made?.type === "VariableDeclarator" ? node(made.init) : null;
    return !!init && init !== call && isCall(init) && calledName(init) === "useState";
  });

/** What is run by an event: the ones of a page that opens are no action. */
const heard = (event: string, said = event): Where =>
  OPENS.test(event) ? { kind: "effect", of: said } : { kind: "handler", event: said };

/** When an argument of a call runs, by what is called. */
function whenPassed(file: File, call: Node, given: Node): Runs | null {
  const args = list(call.arguments);
  const i = args.indexOf(given);
  const plain = calledName(call);
  if (plain) {
    if (ALONG.test(plain) || isSetter(file, call, plain)) return { inline: true };
    if (AFTER_DRAWING.test(plain)) return { place: at({ kind: "effect", of: plain }) };
    if (DELAYS.test(plain)) return { place: at({ kind: "timer", of: plain }) };
  }
  const callee = call.callee as Node;
  const method = callee.type === "MemberExpression" ? (nameOf(callee, callee.computed) ?? "") : "";
  const name = method || plain || "";
  if (LISTENS.test(name) && i > 0) {
    const event = node(args[0])?.value;
    if (typeof event !== "string") return null;
    return { place: at(heard(event)) };
  }
  if (!ON_THE_SPOT.test(method)) return null;
  // A promise's failure is a `catch` written another way.
  if (method === "catch" || (method === "then" && i === 1))
    return { inline: true, under: { kind: "catch", text: ".catch(…)" } };
  return { inline: true };
}

// ---------- A function with a name: where the name is used ----------

/**
 * A function runs where its name is used. One inside another: at the use that runs the soonest — along with the body, then
 * under a condition, then at a place not told, then after an action. One of the module's top level that is not exported is
 * its own body, unless every use of it comes after an action.
 */
function byName(
  file: File,
  f: Node,
  declaration: Node,
  name: string | null,
  top: boolean,
  otherwise: Runs,
): Runs {
  if (!name || (top && exported(file, f, name))) return otherwise;
  const uses = usesOfName(file, f, declaration, name);
  const best = uses.sort((a, b) => lateness(a) - lateness(b))[0];
  if (!best) return otherwise;
  if (top && lateness(best) < LATE) return otherwise;
  return { place: { ...best, fn: name, test: null } };
}

const UNTOLD = 2;
const LATE = 3;
/** 0 — as the page opens, 1 — then, under a condition, 2 — not told, 3 — after an action. */
function lateness(p: Place): number {
  const w = p.where;
  if (w.kind === "inner" || w.kind === "unknown") return UNTOLD;
  if (w.kind === "handler" || w.kind === "timer" || w.kind === "action" || mutates(w)) return LATE;
  return p.under === null ? 0 : 1;
}

/** «POST», «PUT», «PATCH», «DELETE»; one that answers GET too may have run as its page opened. */
const mutates = (w: Where): boolean =>
  w.kind === "route" && w.method.split("/").every(isWritingMethod);

/** The place of each use of a function's name; a use that says nothing of when it runs is none. */
function usesOfName(file: File, f: Node, declaration: Node, name: string): Place[] {
  const scope = functionAround(file, declaration) ?? file.program;
  const ids = file.names.get(name) ?? [];
  // A bundle's one-letter names: not told.
  if (ids.length > USES_READ) return [];
  return ids.flatMap((id) => {
    if (
      inside(id, f) ||
      !inside(id, scope) ||
      isBinding(file, id) ||
      shadowed(file, id, scope, name)
    )
      return [];
    return placeOfUse(file, id) ?? [];
  });
}

/**
 * The uses of a name the module's `declaration` binds that run as what holds them is drawn: along with a body or in a
 * condition of it — not after an action, nor at a time the file does not tell (a function given as a prop).
 */
export function usesAsDrawn(file: File, declaration: Node, name: string): Node[] {
  const value = declaration.type === "VariableDeclarator" ? node(declaration.init) : declaration;
  const called = !!value && FUNCTION.has((unwrapped(value) ?? value).type);
  const ids = file.names.get(name) ?? [];
  if (ids.length > USES_READ) return [];
  return ids.filter((id) => {
    if (inside(id, declaration) || isBinding(file, id) || shadowed(file, id, file.program, name))
      return false;
    const place = called ? placeOfUse(file, id) : placeOf(file, id);
    return place !== null && lateness(place) < UNTOLD;
  });
}

// ---------- What a page says of a node ----------

/** A piece of the text, by offsets. */
export interface Span {
  start: number;
  end: number;
}

/**
 * A piece of the text an element drawn there says ran; `free` — it runs with what holds it, whatever else is drawn; `shared` —
 * other ways lead to it as well: drawn, it does not say by which.
 */
export interface Proof extends Span {
  free?: true;
  shared?: true;
}

const ELEMENTS = new WeakMap<File, Node[]>();

/** The elements written in the file, in its order; a fragment is none — nothing on a page is it. */
export function elementsIn(file: File): Node[] {
  const known = ELEMENTS.get(file);
  if (known) return known;
  const out = file.nodes
    .filter((n) => n.type === "JSXElement" && !isFragment(n))
    .sort((a, b) => a.start - b.start);
  ELEMENTS.set(file, out);
  return out;
}

export const isFragment = (element: Node): boolean => {
  const name = node(element.openingElement)?.name as Node;
  const said = name.type === "JSXMemberExpression" ? (name.property as Node) : name;
  return said.name === "Fragment";
};

/** An element is written there. */
export const draws = (file: File, at: Span): boolean =>
  elementsIn(file).some((e) => e.start >= at.start && e.end <= at.end);

/**
 * The node writes a piece of an element: its tag, what it is given, what stands in it. What a press does (`onClick={…}`) is
 * written on an element and draws nothing.
 */
export function isDrawn(file: File, n: Node): boolean {
  for (let at: Node | undefined = n; at; at = file.parents.get(at)) {
    if (at.type === "JSXElement" || at.type === "JSXFragment") return true;
    if (at.type === "JSXAttribute" && jsxEvent(at)) return false;
  }
  return false;
}

/** `<Dialog>`, `<Tabs.Panel>`: whether it draws what it is given is its own business; `<b>` does. */
const isOfComponent = (element: Node): boolean => {
  const name = node(element.openingElement)?.name as Node;
  return name.type === "JSXMemberExpression" || /^\P{Ll}/u.test(String(name.name));
};

/**
 * What on a page says that `n` ran, when what holds it — `outer`, a component or a declaration of the module — did: an element
 * drawn of its own, of the arm of a condition it is in, of its function, of what follows an early return. Null — nothing more
 * is needed; «untold» — no element can say it: a handler, a value under a condition.
 */
export function provenBy(file: File, n: Node, outer: Node): Proof | null | "untold" {
  let own: Span | null = null;
  const by = (at: Span) => own ?? (draws(file, at) ? at : "untold");
  for (let child = n; child !== outer; ) {
    if (child.type === "JSXElement" && !isFragment(child)) {
      own ??= child;
      if (isOfComponent(child)) return own;
    }
    if (FUNCTION.has(child.type) && (own || draws(file, child) || !runsAlong(file, child)))
      return by(child);
    const parent = file.parents.get(child);
    if (!parent) break;
    if (parent.type === "SwitchCase" && child === parent.test) return ledTo(file, parent);
    if (statementsBefore(parent, child).some((s) => leaves(s, false, false, false)))
      return by({ start: child.start, end: parent.end });
    if (condition(file, parent, child)?.under) return by(child);
    // `onClick={save}`: the element drawn says only that there is what to press.
    if (givenAs(file, parent, child)) return "untold";
    child = parent;
  }
  return own && { start: own.start, end: own.end, free: true };
}

/** What a label of a `switch` leads to: its own statements, else those of the next label that has any. */
function ledTo(file: File, label: Node): Proof | "untold" {
  const cases = list(file.parents.get(label)?.cases);
  const empty = (c: Node | undefined) => !!c && !list(c.consequent).length;
  const from = cases.indexOf(label);
  let to = from;
  while (empty(cases[to])) to++;
  const body = list(cases[to]?.consequent);
  const [first, last] = [body[0], body.at(-1)];
  if (!first || !last) return "untold";
  const span = { start: first.start, end: last.end };
  if (!draws(file, span)) return "untold";
  return to > from || empty(cases[from - 1]) ? { ...span, shared: true } : span;
}

/** What holds the value a node counts into, and the names it is read by. */
interface Value {
  node: Node;
  names: Binding[];
}

const NAMES = new WeakMap<File, Names>();
export const namesIn = (file: File): Names => {
  const known = NAMES.get(file) ?? namesOf(file.program);
  NAMES.set(file, known);
  return known;
};

/**
 * `const half = n / 2`, `half += n`, a function of the body: the value the node is of, in `outer`. Null — it is of none: an
 * element, a condition, a call for what it does.
 */
function heldValue(file: File, n: Node, outer: Node): Value | null {
  const named = (ids: Node[]) => ids.flatMap((id) => namesIn(file).of(id) ?? []);
  for (let at: Node | undefined = n; at && at !== outer; at = file.parents.get(at)) {
    if (at.type === "JSXElement" || (FUNCTION.has(at.type) && draws(file, at))) return null;
    if (at.type === "VariableDeclarator") {
      const ids = declared(at.id);
      // `setHalf` of a state is no way to read it.
      const state =
        isCall(node(at.init) ?? at) &&
        /^use(?:State|Reducer)$/.test(calledName(at.init as Node) ?? "");
      return { node: at, names: named(state ? ids.slice(0, 1) : ids) };
    }
    if (at.type === "AssignmentExpression" && isName(at.left))
      return { node: at, names: named([at.left as Node]) };
    if (at.type === "FunctionDeclaration" && isNode(at.id))
      return { node: at, names: named([at.id]) };
  }
  return null;
}

/** It is read there: not written to, not in the list a hook watches. */
function isRead(file: File, id: Node): boolean {
  const p = file.parents.get(id);
  if (p?.type === "AssignmentExpression" && p.left === id) return false;
  const call = p?.type === "ArrayExpression" ? file.parents.get(p) : undefined;
  return !(call && isCall(call) && /^use[A-Z]/.test(calledName(call) ?? ""));
}

/**
 * The same as `provenBy`, of what came of the node too: a value counted in the body and read in a closed dialog alone was seen by
 * nobody. One proof per reading of the value, however many names it goes through: any of them is enough.
 */
export function shownBy(
  file: File,
  n: Node,
  outer: Node,
  way: ReadonlySet<Node> = new Set(),
): Array<Proof | null | "untold"> {
  const value = heldValue(file, n, outer);
  if (!value) return [provenBy(file, n, outer)];
  const own = provenBy(file, n, value.node);
  if (own !== null) return [own];
  if (provenBy(file, value.node, outer) === "untold") return ["untold"];
  const on = new Set([...way, value.node]);
  const reads = value.names.flatMap((b) =>
    b.refs.filter((id) => !inside(id, value.node) && isRead(file, id)),
  );
  const out = reads.flatMap((id) => {
    const next = heldValue(file, id, outer);
    return next && on.has(next.node) ? [] : shownBy(file, id, outer, on);
  });
  // Read by the body itself — a condition, an effect: it ran with it.
  if (out.includes(null)) return [null];
  return out.length ? out : ["untold"];
}

/** A function that runs whenever the code around it does. */
function runsAlong(file: File, f: Node): boolean {
  const use = runsOf(file, f);
  return use.inline ? !use.under : lateness(use.place) === 0 && use.place.exit === null;
}

function functionAround(file: File, n: Node): Node | null {
  let p = file.parents.get(n);
  while (p && !FUNCTION.has(p.type)) p = file.parents.get(p);
  return p ?? null;
}

/** A name that is not a use: a declaration's, a key's, a member's, an attribute's, an import's. */
function isBinding(file: File, id: Node): boolean {
  const p = file.parents.get(id);
  if (!p) return true;
  if (FUNCTION.has(p.type)) return id === p.id || list(p.params).includes(id);
  if (p.type === "VariableDeclarator") return id === p.id;
  if (p.type === "MemberExpression") return id === p.property && !p.computed;
  // Of `{ save }` the key and the value are one name: the value is the use.
  if (/^(?:Property|MethodDefinition|PropertyDefinition)$/.test(p.type))
    return id === p.key && id !== p.value && !p.computed;
  if (p.type === "AssignmentExpression") return id === p.left;
  return /^(?:JSXAttribute|JSXClosingElement|Import\w+Specifier|ImportSpecifier|LabeledStatement)$/.test(
    p.type,
  );
}

/** Another thing of the same name between the use and the declaration: a parameter, a variable. */
function shadowed(file: File, id: Node, scope: Node, name: string): boolean {
  for (let p = functionAround(file, id); p && p !== scope; p = functionAround(file, p))
    if (nameOf(p.id) === name || boundIn(file).get(p)?.has(name)) return true;
  return false;
}

const BOUND = new WeakMap<File, Map<Node, Set<string>>>();

/** The names each function binds: its parameters, its variables. */
function boundIn(file: File): Map<Node, Set<string>> {
  const known = BOUND.get(file);
  if (known) return known;
  const out = new Map<Node, Set<string>>();
  for (const [name, ids] of file.names)
    for (const id of ids) {
      const f = functionAround(file, id);
      const p = file.parents.get(id);
      const binds =
        f &&
        (list(f.params).some((x) => inside(id, x)) ||
          (p?.type === "VariableDeclarator" && p.id === id) ||
          p?.type === "ArrayPattern" ||
          (p?.type === "Property" && file.parents.get(p)?.type === "ObjectPattern"));
      if (f && binds) out.set(f, (out.get(f) ?? new Set()).add(name));
    }
  BOUND.set(file, out);
  return out;
}

function placeOfUse(file: File, id: Node): Place | null {
  let given = id;
  let p = file.parents.get(given);
  while (p && WRAPPER.has(p.type)) {
    given = p;
    p = file.parents.get(p);
  }
  const inner = at({ kind: "inner", of: null });
  if (!p) return inner;
  if (p.type === "JSXOpeningElement") return placeOf(file, p);
  if (p.type === "UnaryExpression" && p.operator === "typeof") return null;
  // The list a hook watches: no use.
  if (p.type === "ArrayExpression") {
    const call = file.parents.get(p);
    if (call && isCall(call) && /^use[A-Z]/.test(calledName(call) ?? "")) return null;
  }
  const route = routeWhere(routeAround(file, id));
  if (route) return at(route);
  const use = whenGiven(file, p, given);
  if (!use) return inner;
  if (!use.inline) return use.place;
  const place = placeOf(file, p);
  return { ...place, under: place.under ?? use.under ?? null };
}

// ---------- What a framework calls by its name ----------

/** What a top-level function is to a framework that calls it by its name, mark or file. */
function serverSide(file: File, f: Node, name: string | null): Where | null {
  const decorated = routeWhere(decoratedRoute(file, f));
  if (decorated) return decorated;
  if (!name || !exported(file, f, name)) return null;
  // Next's `route.ts`, SvelteKit's `+server.ts`, Astro's endpoints.
  if (METHODS.test(name)) return { kind: "route", method: name, path: nextRoute(file.path) };
  if (file.server) return { kind: "action", name };
  // React Router and Remix: `action` of a route's module, by what it is given.
  if (/^(?:action|clientAction)$/.test(name)) {
    const [p] = list(f.params);
    const said = p ? file.text.slice(p.start, p.end) : "";
    if (/^\{[^}]*\brequest\b/.test(said) || /\bAction(?:Function)?Args\b/.test(said))
      return { kind: "action", name };
  }
  return null;
}

function exported(file: File, f: Node, name: string): boolean {
  const holder = heldBy(file, f);
  for (let p = file.parents.get(holder); p && !FUNCTION.has(p.type); p = file.parents.get(p)) {
    if (/^Export(?:Named|Default)Declaration$/.test(p.type)) return true;
    // A key of an exported object is not the module's own name.
    if (/Expression$/.test(p.type)) return false;
  }
  return (file.names.get(name) ?? []).some(
    (id) => file.parents.get(id)?.type === "ExportSpecifier",
  );
}
