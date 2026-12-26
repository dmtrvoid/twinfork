// The sheet of keys a dialog of the
// workspace's look (components/ui/dialog.tsx, 1040 wide) on «?» or the sidebar's «Shortcuts ?», closed by Esc or by
// «?» again. It lists the keys of the table in src/compare/keytable.ts: the caps are read from the table
// (`keyCaps`), the words are written for every key of the table in src/text/key-words.ts (the type makes a key
// without a line a compile error). The caps are quiet mono, as inside every control; the headings are words.
// «?» opens it from its own listener (fold-keys.ts `useHelpKey`), so on every screen, the narrow pages too.
import { Fragment, useSyncExternalStore } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { type KeyId, keyCaps } from "../../../compare/keytable.js";
import { KEY_WORDS, type KeyGroup, type KeyWord, PAGE_PRESSES } from "../../../text/key-words.js";
import { ZOOM_KEYS } from "../../../text/zoom-words.js";
import { useHelpKey } from "./fold-keys";
import { shortcuts as store } from "./shortcuts-state";

/** What each key does, in the group it is read with (src/text/key-words.ts). */
const WORDS: Record<Exclude<KeyId, "help">, KeyWord> = KEY_WORDS;

const IDS = Object.keys(WORDS) as Array<keyof typeof WORDS>;

/** The caps of a key or a gesture, one list per way: «J or ↓», «Shift L». */
function Caps({ ways }: { ways: readonly (readonly string[])[] }) {
  return (
    <span data-caps className="flex items-center gap-1.5 text-muted-foreground">
      {ways.map((way, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the ways are fixed by the table
        <Fragment key={i}>
          {i > 0 && <span className="text-meta">or</span>}
          <span className="inline-flex items-center gap-1">
            {way.map((cap, j) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the caps are fixed by the table
              <Kbd key={j} variant="quiet" className="text-meta">
                {cap}
              </Kbd>
            ))}
          </span>
        </Fragment>
      ))}
    </span>
  );
}

function Group({ title }: { title: KeyGroup }) {
  return (
    <section data-key-group={title}>
      {/* A group's heading is written as words, not in capitals. */}
      <h3 className="mb-1 text-meta font-normal text-muted-foreground">{title}</h3>
      <ul className="m-0 list-none p-0">
        {IDS.filter((id) => WORDS[id].group === title).map((id) => (
          <li
            key={id}
            data-key-row={id}
            className="grid grid-cols-[7rem_1fr] items-center gap-3 border-b py-1.5 text-ui last:border-b-0"
          >
            <Caps ways={keyCaps(id)} />
            <span className="flex flex-wrap items-baseline gap-x-3">
              <span>{WORDS[id].label}</span>
              {WORDS[id].note && (
                <span className="text-meta text-muted-foreground">{WORDS[id].note}</span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Chords, gestures and presses that are no keys of the table: the caps as drawn, ⌘ standing for Ctrl off a Mac too. */
function Presses({ title, rows }: { title: string; rows: typeof ZOOM_KEYS }) {
  return (
    <section data-key-group={title}>
      <h3 className="mb-1 text-meta font-normal text-muted-foreground">{title}</h3>
      <ul className="m-0 list-none p-0">
        {rows.map((row) => (
          <li
            key={row.label}
            data-key-row={row.label}
            className="grid grid-cols-[7rem_1fr] items-center gap-3 border-b py-1.5 text-ui last:border-b-0"
          >
            <Caps ways={row.caps} />
            <span>{row.label}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ShortcutsSheet() {
  useHelpKey();
  const open = useSyncExternalStore(store.subscribe, () => store.get().open);
  return (
    <Dialog open={open} onOpenChange={(o) => store.set({ open: o })}>
      <DialogContent
        width={1040}
        aria-describedby={undefined}
        // «?» in the sheet closes it: the shell's own listener leaves keys typed in a dialog alone.
        onKeyDown={(e) => {
          if (e.key === "?") {
            e.preventDefault();
            store.set({ open: false });
          }
        }}
        className="max-h-[calc(100dvh-24px)] gap-0 overflow-y-auto p-4"
      >
        <div className="flex items-center gap-3">
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <span className="ml-auto flex items-center gap-1 text-meta text-muted-foreground">
            close <Kbd variant="quiet">Esc</Kbd> or <Kbd variant="quiet">?</Kbd>
          </span>
        </div>
        <div className="mt-3 grid gap-x-10 gap-y-4 md:grid-cols-2">
          <div className="flex flex-col gap-4">
            <Group title="Versions and view" />
            <Presses title="Zoom" rows={ZOOM_KEYS} />
            <Group title="Scenarios" />
            <Group title="Panels" />
          </div>
          <div className="flex flex-col gap-4">
            <Group title="Items" />
            <Presses title="On the page" rows={PAGE_PRESSES} />
          </div>
        </div>
        <p className="mt-4 text-meta leading-snug text-muted-foreground">
          Keys do nothing while the cursor is in a text field. Most of them work with focus on the
          site too; Alt+` switches the version even in a field.
        </p>
      </DialogContent>
    </Dialog>
  );
}
