// The pages the person listed in the config's `routes` that nobody opened yet: under the list, each with «Open». They hold no
// merge; the panel's count says them in place of «ready to merge».
import { Info } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { readableAddresses } from "../../../../text/address.js";
import { FILE_CARD, OFF_PAGE_NOTE } from "../../../../text/review-words.js";
import { useCompare } from "../model";
import { useDecision, useUnviewedRoutes } from "../review/state";

/** Rows of `UnviewedRoutes` shown before «Show all N». */
const ROUTES_SHOWN = 3;

/**
 * The pages the person listed in the config's `routes` that nobody opened yet (the comparison opens
 * the first one only): named as the branch map's pages not viewed are, each with «Open». Its number in the config, a
 * readable address (`readableAddresses`: a base64 query said by what it holds), the whole address on hover.
 */
export function UnviewedRoutes() {
  const { state, actions } = useCompare();
  const left = useUnviewedRoutes();
  // The title says the number the note at the head of the section says — branch pages not viewed, from one source
  // (`unseenPages`: these routes and the pages of the branch map's files, each once); the rows are the routes among them.
  const pages = useDecision()?.pages ?? 0;
  const [all, setAll] = useState(false);
  const routes = state.view?.routes ?? [];
  if (!left.length) return null;
  const said = readableAddresses(routes);
  const rows = all ? left : left.slice(0, ROUTES_SHOWN);
  return (
    <div
      className="mb-1.25 rounded-lg px-2.5 py-2 ring-1 ring-border ring-inset"
      data-testid="unviewed-routes"
      data-pages={left.length}
    >
      <div className="flex items-start gap-2">
        <Info className="mt-0.5 size-3.25 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="text-ui font-medium">
            {OFF_PAGE_NOTE.pagesUnseen(Math.max(pages, left.length))}
          </p>
          <p className="text-meta text-muted-foreground">{OFF_PAGE_NOTE.routesWhy}</p>
          <ul className="m-0 mt-1.5 flex list-none flex-col p-0">
            {rows.map((path) => {
              const at = routes.indexOf(path);
              return (
                <li
                  key={path}
                  className="flex items-start gap-1.5 border-t py-1"
                  data-testid={`route:${at + 1}`}
                >
                  <span className="w-4 shrink-0 pt-0.5 text-right text-meta text-muted-foreground tabular-nums">
                    {at + 1}
                  </span>
                  <span
                    className="min-w-0 flex-1 font-mono text-meta break-all"
                    title={path}
                    data-testid="route-label"
                  >
                    {said[at] ?? path}
                  </span>
                  <Button
                    size="22"
                    variant="soft"
                    className="shrink-0"
                    title={path}
                    onClick={() => actions.open(path)}
                  >
                    {FILE_CARD.open}
                  </Button>
                </li>
              );
            })}
          </ul>
          {left.length > ROUTES_SHOWN && (
            <button
              type="button"
              aria-expanded={all}
              onClick={() => setAll(!all)}
              className="mt-1 cursor-pointer text-meta text-muted-foreground underline decoration-border underline-offset-3"
            >
              {all ? OFF_PAGE_NOTE.routesFewer : OFF_PAGE_NOTE.routesAll(left.length)}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
