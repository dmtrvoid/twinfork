// The words of page areas: the snapshot in the page names an element's area
// with them (src/agent/capture.ts), and the list and the tutorial compare an area with them — so they
// are written once, not typed as a string in each place. A leaf without imports.

/** An area by the landmark role that opens it; `page` — no landmark above, `list` — a list without a name. */
export const AREA = {
  page: "Page",
  banner: "Header",
  navigation: "Navigation",
  contentinfo: "Footer",
  complementary: "Sidebar",
  form: "Form",
  dialog: "Dialog",
  list: "List",
} as const;

/** The landmark roles that open an area, with their words. */
export const LANDMARK_AREA: Readonly<Record<string, string>> = {
  banner: AREA.banner,
  navigation: AREA.navigation,
  contentinfo: AREA.contentinfo,
  complementary: AREA.complementary,
  form: AREA.form,
  dialog: AREA.dialog,
};
