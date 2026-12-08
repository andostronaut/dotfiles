// A Git object spec names an immutable side once resolved. null reads the working file.
import { Buffer } from "buffer";
import { mkdir, unlink, writeFile } from "fs/promises";
import { appHome, exec, settings, window } from "herdr";
import { sh } from "./sh.js";
import { oid, sourceEnds } from "./review.js";

export function sides(source, file, group, range, step) {
  let before, after;
  if (source.kind === "work") {
    before = group === "staged" ? "HEAD" : "";
    after = group === "staged" ? "" : null;
  } else if (source.kind === "history") {
    if (step.sha && (!oid(step.sha) || (step.parent && !oid(step.parent)))) throw new Error("Invalid history revision");
    before = step.sha ? step.parent : "HEAD";
    after = step.sha ?? null;
  } else if (source.kind === "branch") {
    before = range.from;
    after = range.tip;
  } else {
    [before, after] = sourceEnds(source);
    if (group === "untracked") after += "^3";
  }
  const spec = (rev, path) => (rev === "" ? ":0:" : rev + ":") + path;
  const result = [];
  if (file.mark !== "A" && file.mark !== "U" && before != null)
    result.push({ label: "Before", spec: spec(before, file.from ?? file.path) });
  if (file.mark !== "D") result.push({ label: "After", spec: after === null ? null : spec(after, file.path) });
  return result;
}

// Core transports text through exec and caps stdout at 8 MiB. Bound the binary
// input before base64 encoding, and check its decoded length before using it.
const LIMIT = 5 * 1024 * 1024;
const SNAPSHOT = `set -e
if [ "$1" = work ]; then
  path=./$2
  [ -f "$path" ] && [ ! -L "$path" ] || exit 2
  parent=\${path%/*}; parent=\${parent#./}
  [ "$parent" = . ] && parent=''
  [ "$(cd -P -- "\${path%/*}" && pwd -P)" = "$(pwd -P)\${parent:+/}$parent" ] || exit 2
  size=$(wc -c < "$path")
else
  id=$(git rev-parse --verify --end-of-options "$2")
  [ "$(git cat-file -t "$id")" = blob ] || exit 2
  size=$(git cat-file -s "$id")
fi
[ "$size" -le "$4" ] || exit 3
if [ "$1" = work ]; then id=$(git hash-object --no-filters -- "$path"); fi
printf '%s %d\\n' "$id" "$size"
[ "$id" != "$3" ] || exit 0
if [ "$1" = work ]; then head -c "$(($4 + 1))" "$path"; else git cat-file blob "$id"; fi | base64
if [ "$1" = work ]; then
  [ "$id" = "$(git hash-object --no-filters -- "$path")" ] || exit 4
fi`;

const remove = file => unlink(file).catch(() => {});
export async function discard(images) {
  await Promise.all((images ?? []).filter(i => i.asset).map(i => remove(appHome() + "/" + i.asset)));
}

async function checked(command, args) {
  const r = await exec(command, args, { timeout: 10000 });
  if (r.code) throw new Error("Could not decode this image");
  return r.stdout;
}

async function thumbnail(file, png, format) {
  if (window()?.platform === "macos") {
    const info = await checked("sips", ["-g", "format", "-g", "pixelWidth", "-g", "pixelHeight", file]);
    const width = Number(/pixelWidth: (\d+)/.exec(info)?.[1]), height = Number(/pixelHeight: (\d+)/.exec(info)?.[1]);
    if (width && height && info.includes("format: " + format)) {
      if (width * height > 40000000) throw new Error("Image exceeds 40 megapixels");
      await checked("sips", ["-s", "format", "png", "-Z", String(Math.min(1800, Math.max(width, height))), file, "--out", png]);
      return { width, height };
    }
  }
  if (window()?.platform === "windows" && settings()?.wsl) {
    file = (await checked("wslpath", ["-u", file])).trim();
    png = (await checked("wslpath", ["-u", png])).trim();
  }
  const frame = format + ":" + file + "[0]";
  const limits = ["-limit", "memory", "256MiB", "-limit", "map", "256MiB", "-limit", "disk", "0"];
  const info = await checked("magick", ["identify", ...limits, "-ping", "-format", "%w %h", frame]).catch(() => {
    throw new Error("Could not read the image. This format needs ImageMagick 7.");
  });
  const [width, height] = info.trim().split(/\s+/).map(Number);
  if (!width || !height || width * height > 40000000) throw new Error("Invalid dimensions or image exceeds 40 megapixels");
  await checked("magick", [...limits, frame, "-thumbnail", "1800x1800>", png]);
  return { width, height };
}

export async function load(req, path, side, previous) {
  let file, png;
  try {
    const r = await sh(["-c", SNAPSHOT, "diff-image", side.spec === null ? "work" : "blob",
      side.spec ?? path, previous?.asset ? previous.id : "", String(LIMIT)], { cwd: req.root, on: req.on });
    if (r.code === 3) throw new Error("Image exceeds the 5 MiB preview limit");
    if (r.code === 4) throw new Error("Image changed while reading");
    if (r.code) throw new Error("Image could not be read");
    const end = r.stdout.indexOf("\n");
    const [id, size] = r.stdout.slice(0, end).split(" ");
    if (end < 0 || !oid(id)) throw new Error("Image could not be read");
    if (previous?.asset && previous.id === id) return previous;
    const bytes = Buffer.from(r.stdout.slice(end + 1).replace(/\s/g, ""), "base64");
    if (!bytes.length || bytes.length !== Number(size) || bytes.length > LIMIT) throw new Error("Incomplete image");
    const dir = "data/git-diff", name = "image-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
    const ext = path.split(".").pop().toLowerCase(), asset = dir + "/" + name + ".png";
    await mkdir(appHome() + "/" + dir, { recursive: true });
    file = appHome() + "/" + dir + "/" + name + "-source." + ext;
    png = appHome() + "/" + asset;
    await writeFile(file, bytes);
    const dimensions = await thumbnail(file, png, ext === "jpg" ? "jpeg" : ext);
    return { ...side, path, id, asset, ...dimensions };
  } catch (e) {
    if (png) await remove(png);
    return { ...side, error: String(e?.message ?? e) };
  } finally {
    if (file) await remove(file);
  }
}
