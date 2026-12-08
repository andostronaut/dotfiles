// One file's history: the commits that changed it, newest first, each with the name the file
// had then.
//
// Nothing here touches the app, so it runs under `node`: test a change to it there, against
// what a real `git log` prints.

// Commits in the first read, in one that looks for a commit asked for, and the most listed.
export const PAGE = 100, FIND = 1000, MOST = 3000;

const FIELD = "\x1f", RECORD = "\x1e";
// A full commit ID, and nothing else: what a row names becomes an argument of `git diff`.
const OID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

// `--follow` keeps to the file across a rename, and names both paths in the commit that
// renamed it. It lists no merge: a merge that changed the file is not a row. `rev` is a commit
// ID, and the path comes after `--`: neither can be read as an option.
//
// More rows are read as a longer list from the same commit and the same name, never with
// `--skip`: with `--follow` git counts the skipped commits before it keeps to the file, so a
// second page would start with rows of the first. Nor from the last row listed: the rows of a
// side branch are not all behind it.
export const logArgs = (rev, path, limit) => ["log", "--follow", "--no-show-signature", "--name-status", "-z",
  `-n${limit}`, `--format=%x1e%H%x1f%P%x1f%at%x1f%an%x1f%s%x1f`, rev, "--", path];

// [{ sha, parent (the first one, null for a first commit), author, time (seconds), subject,
// mark (M, A, D, or R for a rename), path (the file's name after the commit), from (its name
// before, when the commit renamed it) }], newest first.
//
// With `-z` git ends a commit's line, its status and each path with a NUL, which no subject and
// no name can hold: the text is cut there, and read in that order. A subject and an author's
// name can hold the two separators of the line itself, so what must be exact comes before
// them, and a row is kept only when its IDs are commit IDs: a subject written to look like a
// second commit would otherwise name `--output=…` as one, and `git diff` would write that file.
export function parseLog(text) {
  const out = [], tokens = text.split("\0");
  for (let i = 0; i < tokens.length; i++) {
    const line = tokens[i].replace(/^\n/, "");
    if (!line.startsWith(RECORD)) continue;
    const f = line.slice(1).split(FIELD);
    const status = (tokens[i + 1] ?? "").replace(/^\n/, "");
    if (f.length < 6 || !/^[A-Z]\d*$/.test(status)) continue;
    const two = status[0] === "R" || status[0] === "C";
    const from = two ? tokens[i + 2] : null, path = tokens[i + (two ? 3 : 2)];
    // On to the next commit's line, whatever this one turns out to be.
    i += two ? 3 : 2;
    const sha = f[0], parent = f[1] ? f[1].split(" ")[0] : null;
    if (!OID.test(sha) || (parent !== null && !OID.test(parent)) || !path) continue;
    out.push({ sha, parent, author: f[3], time: Number(f[2]) || 0, subject: f.slice(4, -1).join(FIELD),
      mark: status[0] === "T" ? "M" : status[0] === "C" ? "R" : status[0], path, from });
  }
  return out;
}

// Whether a patch read for two names came back as one file's: git paired them as a rename.
// Two files (one removed, one added) can't be drawn as one diff.
export const paired = (patch) => (patch.match(/^diff --git /gm) ?? []).length === 1;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// A day, for a row of the list: "22 Nov 2026".
export function day(seconds) {
  if (!seconds) return "";
  const d = new Date(seconds * 1000);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}
// A day and a time, for the commit shown: "22 Nov 2026, 14:05".
export function when(seconds) {
  if (!seconds) return "";
  const d = new Date(seconds * 1000), two = (n) => String(n).padStart(2, "0");
  return `${day(seconds)}, ${two(d.getHours())}:${two(d.getMinutes())}`;
}

// The rows of the list: what is not committed first, when the file has any, then the commits.
// `work` is { mark, add, del } or null.
export function rows(steps, work) {
  const out = work ? [{ id: "work", subject: "Uncommitted changes", line: "Not committed", sub: "Against the last commit", mark: work.mark, path: work.path, from: null }] : [];
  for (const s of steps) {
    const renamed = s.from ? `Renamed from ${s.from} · ` : "";
    out.push({ ...s, id: s.sha, line: [s.author, day(s.time)].filter(Boolean).join(" · "),
      sub: `${renamed}${s.sha.slice(0, 7)} · ${s.author} · ${when(s.time)}` });
  }
  return out;
}

// What a request for a file's history must name: a path under the checkout, and at most one
// commit. A request comes from shared state, and what it names is an argument of git.
export function check(source, oid) {
  if (typeof source.path !== "string" || !source.path || source.path.includes("\0")) throw new Error("Choose a file to see its history.");
  if (source.at != null && !oid(source.at)) throw new Error("A file's history starts at a commit.");
}
