# Local notes

## Where these files live

This file, `keys.json`, `layouts/my-main.json` and the nine mod folders below are symlinks into
the dotfiles repo, `~/Developer/repos/github/andostronaut/dotfiles/.config/herdr-app/`, made by
its `scripts/install.sh`. Herdr reads and writes through the links, but it applies a change only
when it sees this folder change, and a write behind a link lands in the repo, so it catches up on
a periodic re-check: 5-10 s late, against 0.1 s for a plain file (measured 2026-12-08).

That is why `settings.json` is a plain file here, not a link: the Settings window writes it and
expects it to apply at once. The repo keeps a copy to seed a new machine; copy this one over it
when settings change and should be recorded. Don't link any other file Herdr's own UI writes.

Edit the repo copies when a tool might replace a file instead of writing into it. A new file or
mod that should be kept goes into the repo and its `install.sh`, then gets linked here; a newly
linked mod folder takes a few seconds before Herdr finds it. Everything else in this folder is
Herdr's.

## Layout

- The shown layout is `my-main`, a clone of Herdr's `main` (0.1.21) made on 2026-12-08 for the
  herdr-powertools mods below. It differs from `main` in five places:
  - root `"link_handlers": ["editor-links"]`, which a shipped layout can't hold;
  - the `files` block runs `file-explorer` and the `changes` block `git-panel`, instead of
    Herdr's `files` and `changes` (same ids, so the tab bar's buttons still toggle them). Set
    them back to `"mod": "files"` / `"mod": "changes"` for Herdr's own panels;
  - a third child of the `panel-body` stack, `search` (`project-search`, props
    `{back: {stack: "panel-body", child: "files"}}`);
  - a 0 px `search-keys` block at the end of the `work` column (`project-search`, props
    `{keys: true, show: {panel, stack, child}}`): the always-present copy that handles its keys;
  - a 28 px `status-row` in place of `main`'s 8 px `work-bottom`: an empty `status-fill` row
    (weight 1), `back-forward` (`back-and-forward`, 76 px) and `quick-actions-status`
    (`quick-actions`, props `{part: "status"}`, 34 px). Both mods need their shown copy there to
    handle their keys and palette entries.
- It keeps using Herdr's shipped mods (sheet-side, sheet-tabs...), which still update, but its
  own JSON no longer follows `main`. To pick up a newer `main`, clone it again and redo the
  changes above (the author's own `layouts/herdr-powertools.json` shows the same nodes).
- Herdr's `sheet-tabs` only knows Files and Changes: while Search is open neither button is lit,
  and a space left with Search open comes back with the panel closed. Harmless.
- `main` itself is untouched; `cmd-shift-l` cycles back to it.

## Third-party mods

From github.com/stefanoginella/herdr-powertools at commit 25cb4bc, copied unmodified, one folder
per package under `packages/`: `back-and-forward`, `file-editor` and `editor-links` (both from
`packages/file-editor`), `file-explorer`, `git-diff`, `git-panel`, `go-to-file`,
`project-search` and `quick-actions`. To update, copy the folders again from those packages and
compare each package's `keys.json` with the sections here. Herdr writes `jsconfig.json` and
`gpui-kit.d.ts` into mod folders itself; ignore them when diffing against upstream.

- git-panel runs `git fetch/pull/push` (with `GIT_TERMINAL_PROMPT=0`) and read-only `gh` queries.
  Its Write Commit Message button runs `claude -p` (Haiku, no tools, no session) with the staged
  diff and recent messages, only when pressed.
- quick-actions keeps saved actions in `data/quick-actions.json` and their output under
  `data/quick-actions/`, which are Herdr's data and not tracked.
- project-search and go-to-file need `rg`; file-editor's PDF previews need Poppler.

Keys merged into `keys.json`:

- `mod:file-editor` and `mod:file-editor > Input`: while the editor has focus, Cmd+W, Cmd+D,
  Cmd+Shift+D, Cmd+B and Cmd+/ close the file, select the next match, duplicate the line, bold
  and comment, instead of the global close-tab, split, sidebar and help keys.
- `global` `cmd-z` → `file-explorer.undo` (kept global on purpose, as packaged): it takes back the
  last move, rename or Trash for 5 minutes while the Files panel is shown, even from a terminal.
  Terminal programs no longer receive Cmd+Z, and a habitual Cmd+Z there can undo a file action.
  Text fields, the editor included, keep their own undo.
- `mod:file-explorer`: Cmd+Alt+C and Cmd+Alt+Shift+C copy the selected entry's path and relative
  path.
- `global` `cmd-shift-f` toggles Search and Files; `f4` / `shift-f4` jump to the next / previous
  match, so terminal programs no longer receive F4 or Shift+F4. Cmd+Shift+F in the editor
  (`mod:file-editor` and its `> Input`) searches the project with the selection. The
  `mod:project-search` sections hold the search field's own keys (Alt+Up/Down for history,
  Down, Tab, Shift+Tab).
- `global` `cmd-shift-left` / `cmd-shift-right` → back-and-forward; `cmd-o` → Go to File, with
  Up/Down in `mod:go-to-file > Input`.
- Quick Actions' packaged `alt-q` is deliberately not bound: in this zsh, Alt+Q is `push-line`
  (Option acts as Alt on this keyboard layout). It opens from the status row or the palette.
- `keys.json` has been edited, so Herdr no longer adds new default shortcuts to it on upgrade:
  add those by hand.

A mod command whose mod isn't installed fails with a toast ("unknown command"), as the search
lens did before `project-search` went in.
