// What the popup runs: the listing of the project's files. And the files opened lately.

import { exec, shared, setShared } from "herdr";
import * as match from "./match.js";
import { sh } from "./sh.js";

// How long a listing may take, and the most it may say, in bytes.
const TIMEOUT = 10000, BYTES = 4000000;
// Another machine may be behind a slow link, and a reply is one piece: a list of megabytes
// can take longer than a listing may, and holds up every other answer from that machine
// meanwhile. So its first answer is a sample (the first files by name, this many bytes of
// them), a search there brings back this many candidates, and either reply is this small.
const REMOTE_SAMPLE = 40 * 1024, REMOTE_MATCHES = 256, REMOTE_BYTES = 48 * 1024;
// The whole list is fetched after the sample when it should take no longer than this (ms),
// going by how long the sample took: the list is then searched here, as on this computer.
const FILL_WITHIN = 3000;
// The files opened lately, by project: { "<machine>\n<folder>": [path under it, newest first] }.
const RECENT = "go-to-file.recent";
// How many are kept for a project, and for how many projects.
const PER = 12, PROJECTS = 40;

// The project's files, as ripgrep lists them: all but what git ignores and git's own folder,
// dotfiles too. That is what the Search panel searches.
//   $1: the most lines, $2: the most bytes, $3: a pattern for high-priority remote matches,
//   $4: the bytes of a sample, or nothing. The rest: patterns, each of which a path must match
//   (match.pattern()). A word typed is only ever one of these arguments, never part of this text.
// It says the repository's top folder (empty outside one) and the folder it runs in, under that
// top, each on a line, then the files from the top (from the folder itself outside a
// repository), sorted, and an empty line: what tells a whole answer from one cut short.
// A sample is the first files that fit in its bytes, and says on stderr how many files and
// bytes there were in all ("go-to-file:all <files> <bytes>"): awk reads them all, so that
// nothing after it closes the pipe before it has counted.
// 127: there is no ripgrep.
const LIST = `command -v rg >/dev/null 2>&1 || exit 127
n=$1; c=$2; preferred=$3; s=$4; shift 4
if top=$(git rev-parse --show-toplevel 2>/dev/null); then pre=$(git rev-parse --show-prefix 2>/dev/null); cd "$top" || exit 1; else top=; pre=; fi
narrow() { if [ $# -eq 0 ]; then cat; else p=$1; shift; rg --ignore-case --no-line-number --no-filename --color never --regexp "$p" - | narrow "$@"; fi; }
take() {
  if [ -z "$preferred" ]; then head -n "$n"; return; fi
  # rg marks the whole matching line; unmarked file paths always start with ./.
  rg --ignore-case --passthru --no-line-number --no-filename --color never --regexp "$preferred" --replace '+$1' - |
  LC_ALL=C awk -v limit="$n" '
    substr($0, 1, 3) == "+./" { print substr($0, 2); if (++hits >= limit) exit; next }
    saved < limit { spare[++saved] = $0 }
    END { for (i = 1; i <= saved && hits + i <= limit; i++) print spare[i] }
  '
}
order() { if [ -n "$preferred" ]; then cat; else LC_ALL=C sort; fi; }
sample() {
  if [ -z "$s" ]; then cat; return; fi
  LC_ALL=C awk -v most="$s" '
    { bytes += length($0) + 1 }
    bytes <= most { print }
    END { printf "go-to-file:all %d %d\\n", NR, bytes | "cat 1>&2" }
  '
}
{ printf '%s\\n%s\\n' "$top" "$pre"; rg --files --hidden --glob '!.git' --path-separator / ./ 2>/dev/null | narrow "$@" | take | order | sample; echo; } | head -c "$c"`;

// Whether the whole list, of `all` bytes, is worth fetching after a sample of `got` bytes
// that took `ms`. The sample's time is mostly the round trip on a fast link, so this takes
// the list for slower than it is: a list left alone is still searched on its machine.
export const worth = (ms, got, all) => ms * all / Math.max(got, 1) <= FILL_WITHIN;

// Lists the files of the project the folder `cwd` is in, on the machine `on`: those that match
// every one of `terms`, all of them with none. Resolves with what match.read() gives, or
// with { error }.
// On another machine, with no terms, the answer is a sample unless `whole`: `cut` when the
// project has more files, and `fill` when the whole list is worth asking for (`whole`).
export async function list(cwd, on, terms = [], whole = false) {
  const sample = Boolean(on) && !terms.length && !whole;
  const limit = on && terms.length ? REMOTE_MATCHES : match.MOST;
  // Preserve strong filename or path matches even when many fuzzy matches
  // would otherwise use up the candidate limit first.
  const term = on ? terms.reduce((a, b) => b.length > a.length ? b : a, "") : "";
  const literal = match.literalPattern(term);
  const preferred = !term ? "" : term.includes("/")
    ? `^(\\./.*${literal}.*)$`
    : `^(\\./(?:.*/)?[^/]*${literal}[^/]*)$`;
  const bytes = !on || whole ? BYTES : REMOTE_BYTES;
  const args = ["-c", LIST, "go-to-file", String(limit + 1), String(bytes), preferred, sample ? String(REMOTE_SAMPLE) : "", ...terms.map(match.pattern)];
  const began = Date.now();
  let done;
  try { done = await sh(args, { cwd, on, timeout: TIMEOUT }); }
  catch (e) {
    const said = String(e?.message ?? e);
    return { error: /tim(ed|e) ?out|took longer than/i.test(said) ? "Listing the files took too long" : said };
  }
  if (done.code === 127) return { error: `ripgrep (rg) is not installed on ${on ?? "this computer"}` };
  if (done.code !== 0) return { error: done.stderr.trim() || "The files could not be listed" };
  const result = match.read(done.stdout, cwd, limit);
  if (preferred) result.paths.sort();
  if (sample) {
    // Without the count (the reply was cut short) the project is taken for too big to list.
    const all = /^go-to-file:all (\d+) (\d+)$/m.exec(done.stderr);
    const files = all ? Number(all[1]) : Infinity, size = all ? Number(all[2]) : Infinity;
    result.cut = result.cut || files > result.paths.length;
    // The whole list has to fit in a reply, with the two lines before it.
    result.fill = result.cut && files <= match.MOST && size < BYTES - REMOTE_BYTES && worth(Date.now() - began, done.stdout.length, size);
  }
  return result;
}

export const key = (root, on) => `${on ?? ""}\n${root}`;

// A path under an absolute folder: a root of `/` would give `//x` (Herdr's Files, 0.1.19).
// The root keeps the terminal's spelling; only the one slash between is added.
export const under = (root, path) => `${root.endsWith("/") ? root : root + "/"}${path}`;

// The files opened lately in a project, newest first.
export function recent(project) {
  const kept = shared(RECENT)?.[project];
  return Array.isArray(kept) ? kept.filter((p) => typeof p === "string") : [];
}

// `path` was opened: it is the newest of its project, and its project the newest of all.
export function remember(project, path) {
  const all = shared(RECENT), kept = all && typeof all === "object" && !Array.isArray(all) ? { ...all } : {};
  const mine = [path, ...recent(project).filter((p) => p !== path)].slice(0, PER);
  delete kept[project];
  const names = Object.keys(kept);
  for (const old of names.slice(0, Math.max(0, names.length - PROJECTS + 1))) delete kept[old];
  setShared(RECENT, { ...kept, [project]: mine });
}
