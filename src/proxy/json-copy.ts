// The proxy's copy of a JSON answer: its shape and its masked value, read from the chunks as
// they pass — the browser's own pipe is untouched (no buffering, no added latency), and nothing holds
// the body whole: the text is decoded and read as a stream (json-reader.ts), the shape and the value
// built as it goes (StreamShape, MaskedStream). An answer of any size up to MAX_JSON_COPY has both
// (a list over 1 MB had no shape, and the data chain did not see it as data at all).
// The value is kept as masking can reach it and masked when first asked for (MaskedLater): most
// answers are never read by the data chain.
import type { IncomingMessage } from "node:http";
import type { Transform } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { type MaskedLater, MaskedStream } from "../data/normalize.js";
import { StreamShape } from "../http-shape/shape.js";
import type { Own } from "../text/own.js";
import { MAX_JSON_COPY } from "../text/rules.js";
import { JsonReader } from "./json-reader.js";

/** Stream decoders of the content encodings the proxy reads. */
const DECODERS: Record<string, () => Transform> = {
  gzip: createGunzip,
  "x-gzip": createGunzip,
  deflate: createInflate,
  br: createBrotliDecompress,
};

/** Can the proxy undo all of `encodings`? */
export const canDecode = (encodings: string[]) =>
  encodings.every((e) => Object.hasOwn(DECODERS, e));

/** Fresh stream decoders undoing `encodings` in order (each one `canDecode`). */
export const decodersFor = (encodings: string[]) =>
  encodings.map((e) => (DECODERS[e] as () => Transform)());

/**
 * What the copy of a JSON response gave: its shape and its value, masked when first asked
 * for (most answers are never read); or why a JSON response gave neither
 *  — a body over the limit, or one cut off or in an encoding we cannot read: the data chain must not
 * take «no value» on both sides for «the same answer».
 */
export type Copied = {
  shape: string | null;
  value?: MaskedLater;
  noValue?: "too-large" | "unread";
};
export const NO_SHAPE: Copied = { shape: null };
export const TOO_LARGE: Copied = { shape: null, noValue: "too-large" };
export const UNREAD: Copied = { shape: null, noValue: "unread" };

/**
 * The copy of a JSON answer the proxy holds whole (an answer it wrote itself):
 * the same shape and masked value as one read from the wire.
 */
export function copyText(text: string, own?: Own): Copied {
  if (Buffer.byteLength(text) > MAX_JSON_COPY) return TOO_LARGE;
  const value = new MaskedStream(Date.now(), own);
  const shape = new StreamShape();
  const reader = new JsonReader([shape, value]);
  try {
    reader.write(text);
    reader.end();
    return { shape: shape.result(), value: value.later() };
  } catch (e) {
    return e instanceof RangeError ? TOO_LARGE : NO_SHAPE;
  }
}

/**
 * The copy of a JSON answer, read alongside its pipe to the browser. Never rejects: a body not JSON
 * is a null shape, one over the limit TOO_LARGE, one cut off or not decodable UNREAD. `encodings` —
 * the content encodings in the order to undo them.
 */
export function copyJson(
  proxyRes: IncomingMessage,
  encodings: string[],
  own?: Own,
): Promise<Copied> {
  if (Number(proxyRes.headers["content-length"] ?? 0) > MAX_JSON_COPY) {
    return Promise.resolve(TOO_LARGE);
  }
  if (!canDecode(encodings)) return Promise.resolve(UNREAD);
  return new Promise((resolve) => {
    // A moment of «now» is within the hour either way.
    const value = new MaskedStream(Date.now(), own);
    const shape = new StreamShape();
    const reader = new JsonReader([shape, value]);
    const text = new TextDecoder();
    const decoders = decodersFor(encodings);
    let wire = 0;
    let read = 0;
    let settled = false;
    let ended = false;

    const settle = (copied: Copied) => {
      if (settled) return;
      settled = true;
      proxyRes.off("data", onWire);
      for (const d of decoders) d.destroy();
      resolve(copied);
    };
    /** A reader's refusal: not JSON, or (RangeError) a shape too large to tell. */
    const refused = (e: unknown) => settle(e instanceof RangeError ? TOO_LARGE : NO_SHAPE);
    const onText = (chunk: Buffer) => {
      if (settled) return;
      read += chunk.length;
      if (read > MAX_JSON_COPY) return settle(TOO_LARGE);
      try {
        reader.write(text.decode(chunk, { stream: true }));
      } catch (e) {
        refused(e);
      }
    };
    const finish = () => {
      if (settled) return;
      try {
        reader.write(text.decode());
        reader.end();
        settle({ shape: shape.result(), value: value.later() });
      } catch (e) {
        refused(e);
      }
    };
    function onWire(chunk: Buffer) {
      wire += chunk.length;
      if (wire > MAX_JSON_COPY) return settle(TOO_LARGE);
      const first = decoders[0];
      if (first) first.write(chunk);
      else onText(chunk);
    }

    // Each decoder feeds the next; the last one feeds the reader.
    decoders.forEach((d, i) => {
      d.on("error", () => settle(UNREAD));
      const next = decoders[i + 1];
      d.on("data", next ? (c: Buffer) => next.write(c) : onText);
      d.once("end", () => (next ? next.end() : finish()));
    });
    proxyRes.on("data", onWire);
    proxyRes.once("end", () => {
      ended = true;
      const first = decoders[0];
      if (first) first.end();
      else finish();
    });
    // Aborted before the end: a body nobody read.
    proxyRes.once("close", () => {
      if (!ended) settle(UNREAD);
    });
  });
}
