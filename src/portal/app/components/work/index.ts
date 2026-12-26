// The workspace's primitives. Words come
// from the callers (src/text/*); state comes from the callers' stores.
export { FoldChevron, type FoldChevronProps, type FoldEdge } from "./FoldChevron";
export { ItemMark, type ItemMarkProps, type ItemMarkState } from "./ItemMark";
export { KindTile, type KindTileProps, TASK_TILE, type TileLook } from "./KindTile";
export { Note, type NoteProps, WARNING_BOX } from "./Note";
export { Rail, RailCell, type RailCellProps, type RailProps } from "./Rail";
export {
  type ReviewState,
  ReviewStateBadge,
  type ReviewStateBadgeProps,
  StateIcon,
} from "./ReviewStateBadge";
export { StepMark, type StepMarkProps } from "./StepMark";
export { VersionDot, VersionTag } from "./VersionTag";
export { SIDE_BG, SIDE_RING, SIDE_RING_SOFT, type VersionSide } from "./version";
