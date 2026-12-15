// The project's noisy fields mounted under /api/pairs/:hash:
//   GET  noise   {marked, found}: the fields marked «always differs — don't compare» for the project
//                (`.twinfork/noise.json`) and the ones base's second asks found noisy in this pair
//   POST noise   {request, field, on, compare?}: mark the field (`on`) or take the mark off → {marked}; `compare` —
//                «Compare it» of a value the server makes anew (src/data/server-made.ts), not «always differs»
// The marks are the project's — every review leaves them out (the requests carry them,
// compare-routes.ts); a portal without the backend watching has no found ones.
import { readMarks, setMark } from "../config/noise.js";
import type { NoisyField, NoisyFields } from "../data/types.js";
import { type PairCtx, type Route, readJson, send } from "../router.js";
import { PAIR_PATH } from "./pair-route.js";

/** A request or a field as the list names them: short text without line breaks. */
const isName = (x: unknown): x is string =>
  typeof x === "string" && x.length <= 300 && !/[\n\r]/.test(x);

/**
 * `found` — what base's second asks found noisy in the pair (its observer, `PairObserver.noisyFields`);
 * none in a portal without the backend watching.
 */
export function noiseRoutes(root: string, found: (hash: string) => NoisyField[]): Route<PairCtx>[] {
  return [
    {
      method: "GET",
      path: `${PAIR_PATH}/noise`,
      handler: ({ res, pair }) => {
        const body: NoisyFields = { marked: readMarks(root), found: found(pair.hash) };
        send(res, 200, body);
      },
    },
    {
      method: "POST",
      path: `${PAIR_PATH}/noise`,
      handler: async ({ req, res }) => {
        const { request, field, on, compare } = (await readJson(req)) as Record<string, unknown>;
        // The field "" is a whole answer that varies (src/http-shape/noise.ts notation).
        if (!isName(request) || !request || !isName(field)) {
          return send(res, 400, { error: "request and field required" });
        }
        if (typeof on !== "boolean") return send(res, 400, { error: "on: true or false required" });
        if (compare !== undefined && typeof compare !== "boolean")
          return send(res, 400, { error: "compare: true or false" });
        const mark = { request, field, ...(compare ? { compare: true as const } : {}) };
        send(res, 200, { marked: setMark(root, mark, on) });
      },
    },
  ];
}
