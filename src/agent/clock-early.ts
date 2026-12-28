// The page's moved clock as a script of its own (CLOCK_PATH), in front of a page's own scripts when they run before the agent: its
// tag says how far. It takes the tag out of the page, as the fence of Google Sheets does.
import { shiftClock } from "./clock.js";

const tag = document.currentScript;
shiftClock(window, Number(tag?.getAttribute("data-shift")));
tag?.remove();
