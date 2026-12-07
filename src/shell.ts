// A word as a person (or an agent) should paste it into a POSIX shell: as is when it is plain,
// else in single quotes with each `'` closed, escaped and reopened.
export const shellQuote = (s: string): string =>
  /^[\w./@:+=-]+$/.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`;

/** `--name X` or `--name=X` anywhere among the arguments; "" — the flag without a value. */
export function takeFlag(args: string[], name: string): { rest: string[]; value?: string } {
  const rest: string[] = [];
  let value: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? "";
    if (a === name) value = (args[++i] ?? "").trim();
    else if (a.startsWith(`${name}=`)) value = a.slice(name.length + 1).trim();
    else rest.push(a);
  }
  return { rest, value };
}
