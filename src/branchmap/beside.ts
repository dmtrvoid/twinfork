// Whether an edit writes what stands beside an element on the page, and not it: a component draws its whole markup, and an edit
// of one `<Card>` of a page makes nothing of the list next to it. Said only when the text proves it of every piece of the edit,
// and only in the plain shapes: the piece is in another child of a tag around the element, or counts a value read in such
// places alone. Whatever may reach the element another way — a condition, an effect, a handler, a hook, a list sorted in place,
// a value assigned later, a component that is given both — is not proved. The keeper's side only (on the parsed text).
import type { DrawnBy } from "../compare/one-change.js";
import { type Binding, declared } from "./edit-names.js";
import { elementsIn, isFragment, jsxEvent, namesIn } from "./edit-place.js";
import { type File, isCall, node } from "./parsed-edit.js";
import { FUNCTION, inside, isNode, type Node, nameOf } from "./scopes.js";

const TAG = /^JSX(?:Element|Fragment)$/;
/** What is written in these is not drawn where they stand: a style is of the whole page. */
const APART = /^(?:style|script|link|meta|title|head|global|globalstyles?|helmet)$/i;
/** They change what they are called on: whoever reads it sees it. */
const IN_PLACE =
  /^(?:sort|reverse|splice|push|pop|shift|unshift|fill|copyWithin|set|add|delete|clear|assign|forEach)$/;
/** They call what they are given at once, for what it gives back. */
const ON_THE_SPOT =
  /^(?:map|flatMap|filter|some|every|find|findIndex|findLast|findLastIndex|reduce|reduceRight|toSorted|from|useMemo)$/;
const HOOK = /^use[A-Z]/;
/** The other half of a state. */
const SETS = /^(?:set[A-Z]\w*|dispatch)$/;

/** `Card` of `<Card>`, `Panel` of `<Tabs.Panel>`: what a component is called on the page. */
function tagOf(element: Node): string {
  const name = node(element.openingElement)?.name as Node | undefined;
  return String((name?.type === "JSXMemberExpression" ? (name.property as Node) : name)?.name);
}

/** `<b>`, `<>`: draws what it is given as it is given; what a component makes of its children is its own business. */
const isPlain = (tag: Node): boolean =>
  tag.type === "JSXFragment" || isFragment(tag) || /^\p{Ll}/u.test(tagOf(tag));

/**
 * The tags of the component `body` the element is on the page by: the one nearest around it, and in it that of the first
 * component on the way down — what stands further is that one's own business. Several of one name — any of them. [] — not told.
 */
function markupOf(file: File, body: Node, { by, elementAt }: Asked): Node[] {
  const all = elementsIn(file).filter((e) => inside(e, body));
  const start = by.at ? elementAt(by.at.line, by.at.column) : null;
  const around = all.find((e) => e.start === start);
  // The page names a place of this text and no tag of the component is there: the page is of another text.
  if (by.at && !around) return [];
  for (const name of [...by.via].reverse()) {
    const named = all.filter((e) => tagOf(e) === name);
    if (around && named.some((e) => e !== around && inside(around, e))) continue;
    const within = around ? named.filter((e) => inside(e, around)) : named;
    // None: it is made by what stands there, or is called otherwise here; a name further down may be another's.
    return within.length ? within : around ? [around] : [];
  }
  return around ? [around] : [];
}

/** The element as the proof asks of it: by what it is on the page; `at` — absent when only the other version has it. */
export interface Asked {
  by: DrawnBy;
  elementAt: (line: number, column?: number) => number | null;
}

/**
 * Every changed node of the file (`changed`), and every read of the names an import brings from the edit's other files
 * (`imported`), is proved to make nothing of the element the component `body` draws.
 */
export function allBeside(
  file: File,
  body: Node,
  asked: Asked,
  changed: readonly Node[],
  imported: readonly Binding[],
): boolean {
  const targets = markupOf(file, body, asked);
  if (!targets.length) return false;
  // `const list = <List/>; … {list}`: the element stands where that name does too.
  for (const t of targets) {
    const held = valueAround(file, body, t);
    if (held === "untold") return false;
    if (!held) continue;
    const reads = readsOf(file, held);
    if (!reads) return false;
    for (const id of reads) if (!targets.includes(id)) targets.push(id);
  }
  const holds = (at: Node) => targets.some((t) => inside(t, at));
  /** The values asked so far; one asked while it is being answered (two that read each other) says nothing against itself. */
  const known = new Map<Node, boolean>();
  const readBeside = (value: Node): boolean => {
    const had = known.get(value);
    if (had !== undefined) return had;
    known.set(value, true);
    const reads = readsOf(file, value);
    const called = FUNCTION.has((node(value.init) ?? value).type);
    const all =
      !!reads?.length && reads.every((id) => (!called || isCalled(file, id)) && beside(id));
    known.set(value, all);
    return all;
  };

  const beside = (from: Node): boolean => {
    if (targets.some((t) => inside(from, t))) return false;
    let drawn = false;
    // The nearest function around is the component itself: what its statements do is done for all it draws.
    let own = true;
    for (let f = file.parents.get(from); f && f !== body; f = file.parents.get(f))
      if (FUNCTION.has(f.type)) own = false;
    for (let at = from; ; ) {
      if (holds(at)) return false;
      if (/^Import(?:Declaration|\w*Specifier)$/.test(at.type)) return readBeside(at);
      if (isValue(at)) return readBeside(at);
      if (!passes(at)) return false;
      if (at.type === "ReturnStatement" && own) return drawn;
      const parent = file.parents.get(at);
      if (!parent) return false;
      if (TAG.test(parent.type) && holds(parent))
        return isPlain(parent) && (parent.children as Node[]).includes(at);
      // `() => <main>…</main>`
      if (parent === body) return drawn && at.type !== "BlockStatement";
      if (FUNCTION.has(at.type)) {
        const given = isCall(parent) && parent.callee !== at && ON_THE_SPOT.test(calledOf(parent));
        if (!given && !isValue(parent)) return false;
        own = nearestFunction(file, parent) === body;
      }
      drawn ||= TAG.test(at.type);
      at = parent;
    }
  };
  /** Nothing but what is drawn where it stands comes of a change in it. */
  const passes = (at: Node): boolean => {
    if (at.type === "JSXAttribute") return !jsxEvent(at) && (at.name as Node).name !== "ref";
    if (TAG.test(at.type))
      return at.type === "JSXFragment" || !(APART.test(tagOf(at)) || givesSetter(file, at));
    // `createGlobalStyle`…``: of the whole page, wherever its tag stands.
    if (at.type === "TaggedTemplateExpression")
      return !/global/i.test(file.text.slice(at.start, (at.quasi as Node).start));
    if (isCall(at)) {
      const name = calledOf(at);
      return !IN_PLACE.test(name) && (!HOOK.test(name) || name === "useMemo");
    }
    if (/^(?:Assignment|Update|Await|Yield)Expression$/.test(at.type)) return false;
    if (!/(?:Statement|^SwitchCase|^CatchClause)$/.test(at.type)) return true;
    // In a function of its own a condition chooses what it gives back; in the component — what all of it draws.
    return (
      at.type === "ReturnStatement" ||
      (at.type !== "ExpressionStatement" && nearestFunction(file, at) !== body)
    );
  };
  return (
    changed.every(beside) &&
    imported.every((b) => !b.exported && b.refs.every((id) => inType(file, id) || beside(id)))
  );
}

/** `<Filter apply={setRows}>`: what else it is given may be what it sets, as it is drawn. An event's waits for the event. */
function givesSetter(file: File, tag: Node): boolean {
  const open = tag.openingElement as Node;
  const setters = settersIn(file);
  return (open.attributes as Node[]).some(
    (a) => !(a.type === "JSXAttribute" && jsxEvent(a)) && setters.some((id) => inside(id, a)),
  );
}

const SETTERS = new WeakMap<File, readonly Node[]>();
/** Where a file reads what sets a state: by the name such a thing has, of the state's own pair, or of a value that holds one. */
function settersIn(file: File): readonly Node[] {
  const known = SETTERS.get(file);
  if (known) return known;
  const names = new Set([...file.names.keys()].filter((n) => SETS.test(n)));
  for (const [name, ids] of file.names)
    if (ids.some((id) => isSetOfState(file, id))) names.add(name);
  const out: Node[] = [];
  // Every name is asked once, those added on the way too.
  for (const name of names)
    for (const id of file.names.get(name) ?? []) {
      out.push(id);
      for (let at = file.parents.get(id); at; at = file.parents.get(at))
        if (isValue(at) && !inside(id, at.id as Node))
          for (const held of declared(at.id)) names.add(String(held.name));
    }
  SETTERS.set(file, out);
  return out;
}

/** `update` of `const [all, update] = useState(…)`. */
function isSetOfState(file: File, id: Node): boolean {
  const pair = file.parents.get(id);
  const value = pair?.type === "ArrayPattern" ? file.parents.get(pair) : undefined;
  const init = node(value?.init);
  return (
    !!pair &&
    (pair.elements as unknown[])?.[1] === id &&
    !!init &&
    isCall(init) &&
    /^use(?:State|Reducer)$/.test(calledOf(init))
  );
}

const inType = (file: File, id: Node): boolean =>
  file.silent.some((s) => s.start <= id.start && s.end >= id.end);

/** `sort` of `rows.sort(…)`, `useMemo` of `React.useMemo(…)`. */
function calledOf(call: Node): string {
  const callee = call.callee as Node;
  return (callee.type === "MemberExpression" ? nameOf(callee.property) : nameOf(callee)) ?? "";
}

/** A function is called there, or drawn as a component; given on as a value it runs who knows when. */
function isCalled(file: File, id: Node): boolean {
  const parent = file.parents.get(id);
  return id.type === "JSXIdentifier" || (!!parent && isCall(parent) && parent.callee === id);
}

function nearestFunction(file: File, n: Node): Node | undefined {
  let at: Node | undefined = n;
  while (at && !FUNCTION.has(at.type)) at = file.parents.get(at);
  return at;
}

/** `const a = …`, `function a() {…}`: what a name stands for. */
const isValue = (n: Node): boolean =>
  n.type === "VariableDeclarator" || (n.type === "FunctionDeclaration" && isNode(n.id));

/** The value of a name in `body` a tag is a part of; null — it is drawn where it stands; «untold» — it is put somewhere. */
function valueAround(file: File, body: Node, tag: Node): Node | null | "untold" {
  for (let at = file.parents.get(tag); at && at !== body; at = file.parents.get(at)) {
    if (isValue(at)) return at;
    if (/^(?:ExpressionStatement|AssignmentExpression)$/.test(at.type)) return "untold";
  }
  return null;
}

/** Where a value or an import is read by its names; null — not told: a name of it goes out of the file. */
function readsOf(file: File, value: Node): Node[] | null {
  const ids =
    value.type === "VariableDeclarator"
      ? declared(value.id)
      : value.type === "FunctionDeclaration"
        ? [value.id as Node]
        : (value.type === "ImportDeclaration" ? (value.specifiers as Node[]) : [value]).map(
            (s) => s.local as Node,
          );
  const names = ids.map((id) => namesIn(file).of(id));
  if (names.some((b) => !b || b.exported)) return null;
  return names.flatMap((b) => {
    // `<form.Field>` reads `form`, though no name in capitals is there.
    const objects = (file.names.get(b?.name ?? "") ?? []).filter(
      (id) => id.type === "JSXIdentifier" && file.parents.get(id)?.type === "JSXMemberExpression",
    );
    return [...new Set([...(b?.refs ?? []), ...objects])].filter(
      (r) => !inside(r, value) && !inType(file, r),
    );
  });
}
