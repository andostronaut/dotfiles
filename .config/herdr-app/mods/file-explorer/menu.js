// The panel's right-click menu, opened as a popup with props { menu: { root, on, path, dir,
// project, repo, tab, diff, history } }. `path` (under root) is the file or folder clicked, null for the header or
// the room under the list. `project` is the repo's top folder, else the panel's own; `repo` only the former.
// `diff` names a changed file by its own checkout root and Git-relative path, and `history` a
// file git has, the same way.
// ↑/↓ move, Enter runs, Esc closes. Drawn like Herdr's own menu.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { appHome, props, closeOverlay, openOverlay, readTextFile, theme, setShared, run } from "herdr";
import * as ops from "./ops.js";
import * as external from "./external-apps.js";

const MOD = "file-explorer";
const DIFF = "git-diff";
// The Search panel: what it reads in shared state, and the command that shows it (its header).
const SEARCH = "project-search";
const ROW = 31;
const ICON = {
  settings: "mods/workspace-chrome/settings.svg",
  open: `mods/${MOD}/open.svg`, trash: `mods/${MOD}/trash.svg`, copy: `mods/${MOD}/copy.svg`, paste: `mods/${MOD}/clipboard.svg`,
  file: `mods/${MOD}/file-plus.svg`, folder: "mods/workspace-chrome/folder-plus.svg",
  rename: "mods/workspace-chrome/square-pen.svg", duplicate: "mods/workspace-chrome/layers.svg", reveal: "mods/workspace-chrome/folder.svg",
  find: "mods/workspace-chrome/search.svg", history: "mods/workspace-chrome/clock.svg", add: "mods/workspace-chrome/files.svg", diff: "mods/workspace-chrome/git-compare.svg",
};

// Rows: { label, icon, act(cx), rule? (a line above) } and { section, rule? } (a heading, not a choice).
function rows(m, apps, diffInstalled) {
  const out = [];
  const opening = (target) => external.choices(apps, target).map(({ id, label }) => ({
    label, icon: external.isReveal(id) ? "reveal" : "open",
    act: () => ops.request({ op: "open", app: id, repo: m.repo, on: m.on, ...target }),
  }));
  // `to`: the folder, under root, that takes what is on the clipboard ("": root itself).
  const paste = (to, rule) => ({ label: `Paste in “${ops.base(to || m.root)}”`, icon: "paste", rule, act: () => ops.request({ op: "paste", root: m.root, on: m.on, to }) });
  // The same, for files picked in the system's file picker, which the panel opens: this copy is
  // gone before the person has picked anything.
  const add = (to) => ({ label: "Add Files…", icon: "add", act: () => ops.request({ op: "pick", root: m.root, on: m.on, to }) });
  const naming = (n) => openOverlay({ mod: MOD, kind: "dialog", width: 440, height: 214, props: { naming: { root: m.root, on: m.on, ...n } } });
  // `into`: the folder, under root, the new file or folder is made in ("": root itself).
  const create = (into, rule) => [
    { label: "New File…", icon: "file", rule, act: () => naming({ into, make: "file" }) },
    { label: "New Folder…", icon: "folder", act: () => naming({ into, make: "folder" }) },
  ];
  // `folder`: the one, under root, the Search panel is asked to search ("": root itself).
  const find = (folder) => ({ label: "Find in Folder…", icon: "find", act: () => {
    setShared(`${SEARCH}.ask`, { folder: folder ? ops.under(m.root, folder) : m.root, on: m.on ?? null, at: Date.now() });
    run(`${SEARCH}.open`);
  } });
  // The path as text, as Search's menu words and copies it: written here, with the click's `cx`,
  // on every system and for every machine. Its own group, apart from Copy (the file itself).
  const copyPath = (path, relative, rule) => ({
    label: relative ? "Copy Relative Path" : "Copy Path", icon: "copy", rule,
    act: (cx) => ops.copyPath(cx, m.root, path, relative),
  });
  const share = ops.canShare(m.on);
  if (m.path) {
    const name = ops.base(m.path), abs = ops.under(m.root, m.path);
    const actions = opening({ path: abs, dir: m.dir });
    // The commits that changed the file, in the diff pane: under Open Diff, when there is one.
    if (!m.dir && m.tab && m.history && diffInstalled) actions.unshift({
      label: "Open History", icon: "history",
      act: () => ops.openPane(DIFF, m.tab, { root: m.history.root, on: m.on ?? null, source: { kind: "history", path: m.history.path } }),
    });
    if (!m.dir && m.tab && m.diff && diffInstalled) actions.unshift({
      label: "Open Diff", icon: "diff",
      act: () => ops.openPane(DIFF, m.tab, { ...m.diff, on: m.on ?? null, source: { kind: "work" } }),
    });
    out.push({ section: name }, ...actions);
    // In the folder clicked, or next to the file clicked.
    out.push(...create(m.dir ? m.path : ops.parent(m.path), actions.length > 0));
    if (m.dir) out.push(find(m.path));
    out.push({ label: "Rename…", icon: "rename", rule: true, act: () => naming({ path: m.path }) });
    out.push({ label: "Duplicate", icon: "duplicate", act: () => ops.request({ op: "copy", root: m.root, on: m.on, from: m.path, dir: m.dir }) });
    if (share) {
      out.push({ label: "Copy", icon: "copy", rule: true, act: () => ops.request({ op: "clip", root: m.root, on: m.on, from: m.path }) });
      // Into the folder clicked, or next to the file clicked.
      out.push(paste(m.dir ? m.path : ops.parent(m.path)), add(m.dir ? m.path : ops.parent(m.path)));
    }
    out.push(copyPath(m.path, false, true), copyPath(m.path, true));
    if (ops.canTrash(m.on)) out.push({
      label: `Move to ${ops.trashName()}…`, icon: "trash", rule: true,
      act: () => openOverlay({ mod: MOD, kind: "dialog", width: 440, height: 176, props: { confirm: {
        title: `Move “${name}” to the ${ops.trashName()}?`,
        detail: m.dir ? `The folder and everything in it go to the ${ops.trashName()}. You can put them back from there.` : `You can put it back from the ${ops.trashName()}.`,
        button: `Move to ${ops.trashName()}`,
        request: { op: "trash", root: m.root, on: m.on, from: m.path },
      } } }),
    });
  }
  const project = m.project ? opening({ path: m.project, dir: true }) : [];
  if (project.length) out.push({ section: `Project · ${ops.base(m.project)}`, rule: Boolean(m.path) }, ...project);
  // Nothing clicked (the header, the room under the list): the folder shown takes what is new,
  // and the paste. Its path can be copied; a relative one would be empty.
  if (!m.path && m.root) {
    out.push({ section: ops.base(m.root), rule: out.length > 0 }, ...create(""), find(""));
    if (share) out.push(paste(""), add(""));
    out.push(copyPath("", false, true));
  }
  if (apps?.settingsInstalled) out.push({ label: "Configure external apps…", icon: "settings", rule: true,
    act: () => run("mod.open", { name: "powertools-settings" }) });
  return out;
}

// Whether there is anything to offer: a menu of nothing isn't opened.
export const any = (m) => rows(m).some((r) => r.act);

export default class Menu {
  init(cx) {
    this.at = 0;
    this.scroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    this.handle.focus();
    const menu = props()?.menu;
    if (menu?.tab && (menu.diff || menu.history)) cx.spawn(async (cx) => {
      this.diffInstalled = await readTextFile(`${appHome()}/mods/${DIFF}/mod.json`).then(text => text != null, () => false);
      this.at = 0;
      cx.notify();
    });
    if (menu && !menu.on) cx.spawn(async (cx) => {
      this.apps = await external.load(menu.on);
      this.at = 0;
      cx.notify();
    });
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    const list = rows(p.menu ?? {}, this.apps, this.diffInstalled);
    const choices = list.filter((r) => r.act);
    // `cx`: the click's or the key's, for what is done at once (the clipboard's text).
    const choose = (r, cx) => {
      closeOverlay(p.overlay);
      r.act(cx);
    };
    const draw = (r, i) =>
      v_flex()
        .flex_none()
        .when(Boolean(r.rule), (el) => el.child(div().mx(7).my(4).h(1).bg(t.border)))
        .child(r.section
          ? div().px(8).pt(3).pb(4).text_size(11).text_color(t.dim).truncate().child(r.section)
          : h_flex()
            .id(`mi-${i}`)
            .h(ROW)
            .px(8)
            .gap(9)
            .rounded(7)
            .items_center()
            .text_color(t.foreground)
            .when(choices[this.at] === r, (el) => el.bg(t.selected))
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => choose(r, cx))
            .child(svg(ICON[r.icon]).size(14).flex_none().text_color(t.muted))
            .child(div().flex_1().min_w(0).truncate().child(r.label)));
    const long = list.reduce((h, r) => h + (r.rule ? 9 : 0) + (r.section ? 24 : ROW), 10) > 620;
    const items = list.map(draw);
    return v_flex()
      .id("menu")
      .track_focus(this.handle)
      .w_full()
      .min_h(0)
      .p(5)
      .bg(t.popover)
      .text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.at = (this.at + 1) % choices.length;
        else if (e.key === "up") this.at = (this.at + choices.length - 1) % choices.length;
        else if (e.key === "enter") { if (choices[this.at]) choose(choices[this.at], cx); }
        else if (e.key === "escape") closeOverlay(p.overlay);
        else return;
        if (long && (e.key === "up" || e.key === "down")) this.scroll.scroll_to_item(list.indexOf(choices[this.at]));
        cx.notify();
      })
      .children(long ? [v_flex().id("menu-rows").h(610).overflow_y_scrollbar().track_scroll(this.scroll).children(items)] : items);
  }
}
