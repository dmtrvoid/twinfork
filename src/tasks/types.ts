// A task set on an element by an external tool (the bridge): Drawbridge writes
// `.moat/moat-tasks-detail.json` into the project, Agentation gives markdown the person copies. Both describe the
// element as the tool saw it on one version (main); the comparison screen later resolves it on base and links
// it to the changes of the review. Pure data, no dependencies.

/** Where a task was set: the external tool. */
export type TaskSource = "drawbridge" | "agentation";

/**
 * The page of a task: app + path from day one. `app` is the config service name; null when
 * the tool gave no host (Agentation) and the config has several web apps — then the task matches the path in any.
 */
export interface TaskPage {
  app: string | null;
  /** `pathname + search`, no hash — the same page key as the comparison screen's. */
  path: string;
}

/** The element as the tool saw it on one version. */
export interface TaskTarget {
  /** The tool's CSS selector, as given; null — an area or a free-form box (Drawbridge "freeform"). */
  css: string | null;
  /** The tool's own label of the element (Drawbridge `elementLabel`, Agentation's element name). */
  label: string;
  /** Lower-case tag, when the tool gives it. */
  tag?: string;
  /** Text of or near the element: the fallback when the selector does not resolve. */
  text?: string;
  /** The box when the task was set, in CSS pixels (Drawbridge `boundingRect`, Agentation position). */
  rect?: { x: number; y: number; w: number; h: number };
  /** `file:line[:col]` the tool read from React debug data (Agentation «Source»), as given. */
  source?: string;
}

/** One task as imported, before it becomes a review item. */
export interface ImportedTask {
  source: TaskSource;
  /**
   * The tool's id (Drawbridge `id`). Agentation markdown has none: `${path}|${css ?? label}`, plus `#k` for the
   * k-th (k≥2) task with the same key in one paste — re-annotating an element is the same task, renumbering
   * does not collide.
   */
  sourceId: string;
  page: TaskPage;
  target: TaskTarget;
  /** The person's words, trimmed; never empty (a task without words is dropped by the parser). */
  text: string;
  /** Drawbridge screenshot, project-relative (`.moat/screenshots/<id>.png`), when the task has one. */
  screenshot?: string;
}
