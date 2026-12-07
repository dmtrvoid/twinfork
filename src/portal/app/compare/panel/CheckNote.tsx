// The versions parted at a
// click because the idle version's browser stopped the form on a field whose check is this item (`required: added`) — the
// item says what each version does: the page answered the click itself in one, the browser's own hint in the other; what
// was drawn since is this item's, folded. No line over the site, no card «Versions diverged» (src/compare/diverged.ts).
import { DIVERGED_CHECK } from "../../../../text/diverged-words.js";
import { SIDE_NAMES } from "../../pairs/format";
import { useCompare } from "../model";

/** «Field “Title”» → «“Title”»: the field by its name as the item quotes it. */
const named = (label: string) => label.match(/“[^”]*”/)?.[0] ?? label;

export function CheckNote({ uid }: { uid: string }) {
  const { state } = useCompare();
  const d = state.diverged;
  const check = d?.check;
  if (!d || !check || check.item !== uid) return null;
  return (
    <div data-testid="check-note" className="mt-2 border-t pt-1.5 text-meta">
      <p className="m-0 font-medium">
        {DIVERGED_CHECK.head(d.step, named(check.field), check.empty)}
      </p>
      <dl className="m-0 mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
        <dt className="text-muted-foreground">{SIDE_NAMES[d.acted]}</dt>
        <dd className="m-0" data-check-side={d.acted}>
          {DIVERGED_CHECK.acted(d.what)}
        </dd>
        <dt className="text-muted-foreground">{SIDE_NAMES[d.idle]}</dt>
        <dd className="m-0" data-check-side={d.idle}>
          {DIVERGED_CHECK.idle(check.message)}
        </dd>
      </dl>
      {d.hidden > 0 && (
        <details className="mt-1 text-muted-foreground">
          <summary className="cursor-pointer">{DIVERGED_CHECK.since(d.hidden)}</summary>
          <ul className="m-0 mt-0.5 pl-4">
            {d.what.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
