// The strip of the open change's code on the stage: while it stands, each page is told how much of its window is left above it
// and what to keep in sight there (compare/uncover.ts); the slow show takes the strip away while it plays, and it is back after.
import { useEffect } from "react";
import { branchWord } from "../../../text/older-words.js";
import { ChangeCode } from "./ChangeCode";
import { stripTop, useStageSize } from "./geometry";
import { useEscCloses } from "./hooks";
import { useCompare } from "./model";
import { useCodePick } from "./panel/reason-mode";
import { stripUp, useStripRooms } from "./view-zoom";

export function CodeStrip() {
  const { state, actions } = useCompare();
  const size = useStageSize();
  const of = stripUp(state) ? state.changeCode : null;
  const rooms = useStripRooms();
  const picking = useCodePick();
  // One ask per what it says: the change is told anew on many renders, the page is to move once.
  const ask = of && rooms ? JSON.stringify({ place: of.place, rooms }) : null;
  useEffect(() => actions.uncover(ask === null ? null : JSON.parse(ask)), [ask, actions]);
  const close = () => actions.openCode(null);
  useEscCloses("code", of !== null, close);
  if (!of) return null;
  return (
    <ChangeCode
      id={of.id}
      files={of.files}
      lines={picking?.lines ?? null}
      onPick={picking?.pick ?? null}
      branch={branchWord(state.pair?.older)}
      top={stripTop(size)}
      codeOf={actions.codeOf}
      onClose={close}
    />
  );
}
