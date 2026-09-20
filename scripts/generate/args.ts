/** Minimal --flag value parser, so the generate scripts stay dependency-free. */
export function parseArgs(argv = process.argv.slice(2)): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = { _: undefined };
  const positional: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        out[key] = next;
        i++;
      } else {
        out[key] = "true";
      }
    } else {
      positional.push(a);
    }
  }

  out._ = positional.join(" ") || undefined;
  return out;
}
