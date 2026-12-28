// The clock of a page a scenario set a date for (a `date` step): `Date` says the time moved by `shift`, and goes on from there. The
// page's alone: the version's server, its database and a Web Worker keep the real one — what the server counts by today's
// date is not brought about here. Moved before the app's first script, in both versions by as much, for the life of the
// document. The agent itself lives by the real clock (`realNow`): its times are read next to the proxy's.
// What it does not hold: a page rendered by its server comes with the real date and is put right by the app's own code, if it does so; the end of a cookie
// set by a script that runs before the agent is the page's, as its name is (cookies.ts).

/** Where the page keeps the machine's clock once its own is moved: the agent finds there what a script before it did. */
const KEY = "__twinforkClock";
type Host = { Date: DateConstructor; Intl: typeof Intl; Temporal?: unknown };

/** The machine's clock, once the page's is moved. */
let machine: (() => number) | null = null;

/** The time as the machine has it, whatever the page's clock says. */
export const realNow = (): number => (machine ?? Date.now)();

/** The time as the page has it: what its words and its data are read against. */
export const pageNow = (): number => Date.now();

/** `Date`, `Intl.DateTimeFormat` and `Temporal.Now` of `host` say the time `shift` ms away. */
export function shiftClock(host: Host, shift: number): void {
  const there = (host as unknown as Record<string, (() => number) | undefined>)[KEY];
  if (there) {
    machine = there;
    return;
  }
  const RealDate = host.Date;
  const given = RealDate.now;
  const real = given.bind(RealDate);
  machine = real;
  Object.defineProperty(host, KEY, { value: real });
  const now = () => real() + shift;
  // A proxy, not a class of its own: `instanceof`, `Date.prototype` and a subclass of the app's stay what they were.
  host.Date = new Proxy(RealDate, {
    construct: (of, args, made) => Reflect.construct(of, args.length ? args : [now()], made),
    apply: (of) => new of(now()).toString(),
    // A `Date.now` of the app's own, put in place of the browser's, is the app's.
    get: (of, key, me) => (key === "now" && of.now === given ? now : Reflect.get(of, key, me)),
  });
  // The app finds the clock by any date it holds too.
  Object.defineProperty(RealDate.prototype, "constructor", {
    value: host.Date,
    configurable: true,
    writable: true,
  });
  // A format asked for no date says today's.
  const formats = host.Intl.DateTimeFormat.prototype;
  const format = Object.getOwnPropertyDescriptor(formats, "format");
  if (format?.get) {
    const { get } = format;
    Object.defineProperty(formats, "format", {
      ...format,
      get(this: Intl.DateTimeFormat) {
        const own = get.call(this) as (d?: Date | number) => string;
        return (d?: Date | number) => own(d === undefined ? now() : d);
      },
    });
  }
  const parts = formats.formatToParts;
  formats.formatToParts = function (d) {
    return parts.call(this, d === undefined ? now() : d);
  };
  shiftTemporal(host.Temporal, now);
}

interface Zoned {
  toPlainDate(): unknown;
  toPlainTime(): unknown;
  toPlainDateTime(): unknown;
}
interface TemporalLike {
  Instant: { fromEpochMilliseconds(ms: number): { toZonedDateTimeISO(zone: unknown): Zoned } };
  Now: Record<string, (zone?: unknown) => unknown>;
}

/** Browsers that have `Temporal` ask it for now past `Date`. */
function shiftTemporal(temporal: unknown, now: () => number): void {
  if (!temporal) return;
  const { Instant, Now } = temporal as TemporalLike;
  const zoned = (zone?: unknown) =>
    Instant.fromEpochMilliseconds(now()).toZonedDateTimeISO(zone ?? Now.timeZoneId?.());
  Now.instant = () => Instant.fromEpochMilliseconds(now());
  Now.zonedDateTimeISO = zoned;
  Now.plainDateISO = (zone) => zoned(zone).toPlainDate();
  Now.plainTimeISO = (zone) => zoned(zone).toPlainTime();
  Now.plainDateTimeISO = (zone) => zoned(zone).toPlainDateTime();
}
