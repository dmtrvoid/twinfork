// The panel's filter (All / Left / Comments …) as the cards under it read it: with «Comments» a lens element's card shows
// only the changes inside that were commented.
import { createContext, useContext } from "react";
import type { ItemFilter } from "../review/state";

export const ItemFilterContext = createContext<ItemFilter>("all");
export const useItemFilter = (): ItemFilter => useContext(ItemFilterContext);
