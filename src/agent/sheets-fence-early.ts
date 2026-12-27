// The fence as a script of its own (SHEETS_FENCE_PATH), in front of a page's own scripts when they run before the agent. It
// takes its tag out of the page: a framework that matches `<head>` by position finds what its server wrote.
import { installSheetsFence } from "./sheets-fence.js";

installSheetsFence();
document.currentScript?.remove();
