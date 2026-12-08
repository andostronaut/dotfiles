# Local notes

## Where these files live

This file, `keys.json`, `settings.json`, `layouts/my-main.json` and the four mod folders below
are symlinks into the dotfiles repo, `~/Developer/repos/github/andostronaut/dotfiles/.config/herdr-app/`,
made by its `scripts/install.sh`. Herdr reads and writes through the links (checked 2026-12-08),
so a change made in the app shows up in that repo as a dirty file. Edit the repo copies when a
tool might replace a file instead of writing into it. A new file or mod that should be kept goes
into the repo and its `install.sh`, then gets linked here. Everything else in this folder is
Herdr's.

## Layout

- The shown layout is `my-main`, a clone of Herdr's `main` (0.1.21) made on 2026-12-08 for the
  herdr-powertools mods below. It differs from `main` in four places:
  - root `"link_handlers": ["editor-links"]`, which a shipped layout can't hold;
  - the `files` block runs `file-explorer` instead of Herdr's `files` (same id, so the tab bar's
    Files button still toggles it). Set it back to `"mod": "files"` for Herdr's own panel;
  - a third child of the `panel-body` stack, `search` (`project-search`, props
    `{back: {stack: "panel-body", child: "files"}}`);
  - a 0 px `search-keys` block at the end of the `work` column (`project-search`, props
    `{keys: true, show: {panel, stack, child}}`): the always-present copy that handles its keys.
- It keeps using Herdr's shipped mods (sheet-side, sheet-tabs, changes...), which still update,
  but its own JSON no longer follows `main`. To pick up a newer `main`, clone it again and redo
  the changes above (the author's own `layouts/herdr-powertools.json` shows the same nodes).
- Herdr's `sheet-tabs` only knows Files and Changes: while Search is open neither button is lit,
  and a space left with Search open comes back with the panel closed. Harmless.
- `main` itself is untouched; `cmd-shift-l` cycles back to it.

## Third-party mods

From github.com/stefanoginella/herdr-powertools at commit 25cb4bc, copied unmodified:
`file-editor` and `editor-links` (`packages/file-editor`), `file-explorer`
(`packages/file-explorer`), `project-search` (`packages/project-search`, needs `rg`). To update, copy the folders again from those packages and compare
each package's `keys.json` with the sections here. Herdr writes `jsconfig.json` and
`gpui-kit.d.ts` into mod folders itself; ignore them when diffing against upstream.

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
- `keys.json` has been edited, so Herdr no longer adds new default shortcuts to it on upgrade:
  add those by hand.

Not installed: `git-diff`, so Open Diff and Open History stay hidden in the explorer and editor.
A mod command whose mod isn't installed fails with a toast ("unknown command"), as the search
lens did before `project-search` went in.
