/**
 * A small gitignore-flavoured glob matcher.
 *
 * Supported: `**` (any characters, crossing `/`), `*` (any characters except
 * `/`), `?` (one character except `/`). Everything else is literal.
 */

function escapeLiteral(char: string): string {
  return /[.*+?^${}()|[\]\\]/.test(char) ? `\\${char}` : char;
}

export function globToRegExp(pattern: string): RegExp {
  let source = "";
  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i]!;
    if (char === "*") {
      if (pattern[i + 1] === "*") {
        // `**`
        i += 1;
        if (pattern[i + 1] === "/") {
          i += 1;
          source += "(?:.*/)?";
        } else {
          source += ".*";
        }
      } else {
        source += "[^/]*";
      }
      continue;
    }
    if (char === "?") {
      source += "[^/]";
      continue;
    }
    source += escapeLiteral(char);
  }
  return new RegExp(`^${source}$`);
}

/**
 * True when `target` matches `pattern`. A pattern without wildcards also
 * matches anything underneath it, so `src` matches `src/api/payments.ts`.
 */
export function matchGlob(pattern: string, target: string): boolean {
  const cleanPattern = pattern.replace(/\/+$/, "");
  const cleanTarget = target.replace(/\/+$/, "");
  if (cleanPattern.length === 0) return false;
  if (globToRegExp(cleanPattern).test(cleanTarget)) return true;
  // Directory-prefix match: `src` (or `src/**`-less patterns) covers its files.
  if (!/[*?]/.test(cleanPattern)) {
    return cleanTarget.startsWith(`${cleanPattern}/`);
  }
  return false;
}

/** Splits a path into segments, treating `""` as "no segments" (the root). */
function segmentsOf(value: string): string[] {
  const clean = value.replace(/\/+$/, "");
  return clean.length === 0 ? [] : clean.split("/");
}

/**
 * Could `pattern` match anything at or below `dir`?
 *
 * Both are compared in the same space: either both absolute, or both relative
 * to the project root (where `dir` is `""` for the root itself).
 *
 * The comparison walks the two segment lists side by side:
 *
 * - run out of directory segments → every remaining pattern segment sits
 *   inside `dir`, so the pattern covers something in it (`src/**` vs `src`,
 *   `src/api/*.ts` vs `src`);
 * - hit a `**` in the pattern → it spans any number of segments, so anything
 *   below this point can match (`**\/*.ts` vs `src/api`);
 * - run out of pattern segments while the directory goes deeper → the pattern
 *   is shallower than `dir` and cannot reach into it (`src/api.ts` vs
 *   `src/api`; a wildcard-free ancestor like `src` is already handled by
 *   `matchGlob`'s directory-prefix rule);
 * - otherwise the segments must match one-for-one as single-segment globs
 *   (`packages/*\/src` vs `packages/core`).
 */
export function globCoversDirectory(pattern: string, dir: string): boolean {
  // The glob naming the folder itself, or a wildcard-free ancestor of it.
  if (matchGlob(pattern, dir)) return true;

  const patternSegments = segmentsOf(pattern);
  const dirSegments = segmentsOf(dir);

  for (let i = 0; i < dirSegments.length; i += 1) {
    const segment = patternSegments[i];
    if (segment === undefined) return false;
    if (segment === "**") return true;
    if (!globToRegExp(segment).test(dirSegments[i]!)) return false;
  }
  // Every directory segment was consumed; whatever the pattern has left over
  // describes paths inside `dir`.
  return true;
}

/**
 * Expands `{a,b}` alternatives, innermost group first: `src/{a,b}/*.ts` →
 * `src/a/*.ts`, `src/b/*.ts`. A pattern without braces comes back unchanged.
 */
export function expandBraces(pattern: string): string[] {
  const open = pattern.indexOf("{");
  if (open < 0) return [pattern];

  let depth = 0;
  let close = -1;
  for (let i = open; i < pattern.length; i += 1) {
    const char = pattern[i]!;
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        close = i;
        break;
      }
    }
  }
  if (close < 0) return [pattern]; // unbalanced; treat literally

  const before = pattern.slice(0, open);
  const after = pattern.slice(close + 1);
  const alternatives: string[] = [];
  let current = "";
  let nested = 0;
  for (const char of pattern.slice(open + 1, close)) {
    if (char === "{") nested += 1;
    else if (char === "}") nested -= 1;
    if (char === "," && nested === 0) {
      alternatives.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  alternatives.push(current);

  const out: string[] = [];
  for (const alternative of alternatives) {
    out.push(...expandBraces(`${before}${alternative}${after}`));
  }
  return out;
}

/**
 * Leading segments of a `/`-separated glob before the first one holding a
 * wildcard (`*` or `?`), trailing slashes ignored: `src/api/**` → `src/api`,
 * `**\/*.ts` → `""`.
 */
export function globLiteralPrefix(pattern: string): string {
  const segments = pattern.replace(/\/+$/, "").split("/");
  const literal: string[] = [];
  for (const segment of segments) {
    if (/[*?]/.test(segment)) break;
    literal.push(segment);
  }
  return literal.join("/");
}

/**
 * Does a project-relative pattern aim at one folder below the project root
 * (`folderPath`, project-relative and not empty) rather than at the whole
 * project? It does when it names the folder itself, or when its literal
 * prefix (`globLiteralPrefix`) is the folder or sits inside it. A pattern that
 * starts with a wildcard has an empty literal prefix: it covers the root too.
 */
export function patternAimsAtFolder(pattern: string, folderPath: string): boolean {
  const clean = pattern.replace(/\/+$/, "");
  if (clean === folderPath) return true;
  const literal = globLiteralPrefix(clean);
  if (literal === "") return false;
  return literal === folderPath || literal.startsWith(`${folderPath}/`);
}
