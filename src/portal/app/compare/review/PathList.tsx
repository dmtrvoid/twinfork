// The files something is said of, each named: a long list scrolls inside, nothing of it is folded away.

export function PathList({ paths }: { paths: readonly string[] }) {
  return (
    <p className="max-h-30 overflow-y-auto font-mono text-caption font-normal wrap-anywhere">
      {paths.map((path) => (
        <span key={path} className="block">
          {path}
        </span>
      ))}
    </p>
  );
}
