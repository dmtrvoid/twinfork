// The files something is said of, or the changes of the branch by their names, each named: a long list scrolls inside, nothing
// of it is folded away.
import { cn } from "@/lib/utils";
import { useReviewView } from "./state";

export function PathList({ paths }: { paths: readonly string[] }) {
  // A name is words of the screen; a path is code.
  const names = !!useReviewView()?.edits;
  return (
    <p
      className={cn(
        "max-h-30 overflow-y-auto font-normal wrap-anywhere",
        names ? "text-meta" : "font-mono text-caption",
      )}
    >
      {paths.map((path) => (
        <span key={path} className="block">
          {path}
        </span>
      ))}
    </p>
  );
}
