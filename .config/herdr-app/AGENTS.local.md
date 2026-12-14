# Local notes

## Where these files live

This file is a symlink into the dotfiles repo,
`~/Developer/repos/github/andostronaut/dotfiles/.config/herdr-app/`, made by its
`scripts/install.sh` (`--only herdr-app` links just this app's entries). Every mod folder here
links into the person's herdr-mods clone, `~/Developer/repos/github/andostronaut/herdr-mods`
(see "herdr-mods" below): their own mods from `<name>/mods/<name>`, the other authors' from
`mods/<name>`. Herdr reads and writes through links, but it applies a change only when it sees
this folder change, and a write behind a link lands in the repo, so it catches up on a
periodic re-check: 5-10 s late, against 0.1 s for a plain file (measured 2026-12-08).

So the files Herdr watches and applies are plain files here, with copies kept in the repos:
`keys.json` and `settings.json` in dotfiles, `layouts/herdgrid.json` and its card
`layouts/herdgrid.svg` in herdr-mods. Edit them here; they apply at once. To record a change,
copy them over the repo's copies (the dotfiles README has the commands) and commit there.
Never link a file Herdr watches.

Edit mods in herdr-mods, where the real files are. A mod that is on screen doesn't pick up edits
behind its link at all (seen 2026-12-08, not even after touching the link) until it starts again:
change its block's props and back in `herdgrid.json`, reopen it, or `herdr-app do app.restart`.
A new mod that should be kept goes into herdr-mods, whose `install.sh` links it here; a newly
linked mod folder takes a few seconds before Herdr finds it. Everything else in this folder is
Herdr's.

`herdr-app check` writes its environment out byte by byte at background priority, so while
something else keeps the disk busy (another worktree's tests) it can hang for minutes (seen
2026-12-10). With a small environment it takes a second:
`env -i HOME="$HOME" PATH="$PATH" herdr-app check <folder>`.

## Layout

- The shown layout is `herdgrid` (`layouts/herdgrid.json`), which Settings lists by its root
  `"title"`, "Herdgrid". It was `my-main` until 2026-12-09 and `herdr-zen` ("Herdr Zen") until
  2026-12-10, when the person renamed it Herdgrid and published it from herdr-mods (file, title,
  and its options in `settings.json`, now `layouts.herdgrid`). herdr-mods' `RECIPE.md` is its
  full brief. It is a clone of Herdr's `main` (0.1.21) made on 2026-12-08 for the mods below,
  and differs from `main` in these places:
  - root `"title": "Herdgrid"`, `"preview": "layouts/herdgrid.svg"` (its card in Settings, drawn
    2026-12-10 like the shipped ones) and `"link_handlers": ["editor-links"]`, which a shipped
    layout can't hold;
  - the `tabs` block runs `better-tabs` (still 46 px and `window_drag`; it resizes the block as
    tabs wrap), with props `buttonLabels: "auto"` (named buttons while they all fit, icons alone
    named in their tooltips when the window is narrow: icon-only from 2026-12-10, the person
    asked for the room, then on 2026-12-13 for the names back if they fit), `bottomBorder:
    false` (no line under the bar, which ran across the top of the panes' own frames; the person
    asked on 2026-12-10), `rememberPanels: {container: "panel", stack: "panel-body"}` and seven
    `buttons` of action type `panel`: files, changes, prs → `pull-requests` (beside Changes
    since 2026-12-14, when the person asked for Artifacts and Crews just before Automations),
    artifacts → `artifacts` (icon `mods/herdshelf/shapes.svg`), crews → `crews`
    (`mods/herdcrew/boxes.svg`, Lucide's boxes, since 2026-12-12; before, `users.svg`),
    automations → `automations`, then pad → `pad` (`mods/herdpad/square-text.svg`, last since
    2026-12-12, as the person asked);
  - the `sidebar-lists` column (sheet-side's Spaces and Agents parts) is one block,
    `herdrail` (the person's copy of better-sidebar with a rail, since 2026-12-10; before,
    `better-sidebar`) with props `{view: "lists", menu: "herdgrid-menu"}`: Spaces and Agents tabs (its `combined`
    setting, on by default), each space's tabs and agents beneath it, agents grouped by state.
    The user asked for this look from munza's screenshot. Herdr's "Search or run" box
    (it ran `app.palette`, ⇧⌘P here) belonged to sheet-side's spaces part and went with it.
    Since 2026-12-10, at the person's request, Herdrail has a search button (before sort and
    +, on both tabs, and on the rail) that opens the picker (`mod.open:picker`, ⌘P here);
  - the `files` block runs `file-explorer` and the `changes` block `git-panel`, instead of
    Herdr's `files` and `changes` (same ids, so the tab bar's buttons still toggle them). Set
    them back to `"mod": "files"` / `"mod": "changes"` for Herdr's own panels;
  - five more `panel-body` children, `artifacts` (`herdshelf`) and `crews` (`herdcrew`), after
    `changes` (since 2026-12-10), `pull-requests` (`branch-pr`) and `automations`
    (`automations`), then `pad` (`herdpad`, since 2026-12-11, last since 2026-12-12), those two
    with props `{bare: true}` (a `Local:` prop in herdr-mods, 2026-12-10: drawn flat like
    Artifacts, with no frame of their own and a 32px header; the person asked for their inset
    frames to go); `linear-issues` (`branch-issue`, its Issues button with it) was removed on
    2026-12-13: the person's organization gives no Linear API key.
  - a third child of the `panel-body` stack, `search` (`project-search`, props
    `{back: {stack: "panel-body", child: "files"}, bare: true}`; `bare` because it only
    detects Herdr's own `sheet` node, so without it it drew a frame here);
  - a 0 px `search-keys` block at the end of the `work` column (`project-search`, props
    `{keys: true, show: {panel, stack, child}}`): the always-present copy that handles its keys;
  - a 28 px `status-row` in place of `main`'s 8 px `work-bottom`: `herdline` (weight 1, the
    `herdline` mod, Herdline, no props: chips for the focused worktree, branch, ↑ ↓, changed,
    staged and stashes, which the person asked for on 2026-12-09 to look like cybertron288's
    session-bar; it replaced an empty `status-fill` row. Until 2026-12-10 it was `worktrees` with
    props `{part: "status"}`, then for a day `worktree-status`), then `status` (34 px,
    `usage-status`, no props: the gauge, its panel opening above it, put back here on 2026-12-11
    at the person's request after a day in the sidebar's footer) and `awake` (72 px, `herdawake`,
    Herdawake's On/Off control, since 2026-12-11). A `quick-actions-status` block (34 px) sat
    there until the person removed Quick Actions on 2026-12-10 as unneeded;
  - the sidebar's top bar, `sidebar-top`, is one block again: `sheet-side` `{part: "top"}`, 46 px,
    `window_drag`, just the fold button. From 2026-12-10 it was a row with Back and Forward
    (`back-and-forward` `{top: true}`) before the fold button; on 2026-12-11 the person had Back
    and Forward removed altogether (its block, its `cmd-shift-left` / `cmd-shift-right` keys and
    its folder in herdr-mods);
  - its footer, `sidebar-footer`, is a row too: `sidebar-machines` (Herdrail `{view: "machines"}`,
    the machine picker of Herdr's footer: its icon, the machine's name and a chevron, a dropdown
    again since 2026-12-11 at the person's request after a day as the icon alone; folded to the
    rail, the icon alone beside the gear, which the person missed there, and nothing in a block
    under 32 px) and `sidebar-settings` (Herdrail `{view: "settings"}`, 36 px). The usage gauge
    sat between them on 2026-12-10 (`usage-status` `{hairline: true, anchor: "bottom_left"}`,
    props it still takes). Both buttons are 24 px in the 32 px row, so their hover sits 4 px clear
    of the row's line and the window's edge (the person found 28 px too tight, 2026-12-11).
    sheet-side's own footer can't take a block between its picker and its gear, hence Herdrail's
    two views;
  - a 0 px `dock-badge` block, the last child of `work` (`cria-dock-badge`, no props). It draws
    nothing, but must stay in the layout and not `hidden`: a hidden block never starts its mod,
    and without it the Dock badge stops updating.
  - three more 0 px blocks after it, since 2026-12-10, for the same reason: `focus-keys`
    (`herdgrid-focus`, which hears `cmd-.`), `alerts` (`better-alerts`) and `crew-engine`
    (`herdcrew` `{engine: true}`, which delivers crew messages), and since 2026-12-11
    `awake-engine` (`herdawake` `{engine: true}`, which holds the computer awake, so focus
    mode hiding the status row doesn't stop it).
- It still uses Herdr's `sheet-side` for the sidebar's fold button (and its machines popup),
  which keep updating, but its own JSON no longer follows `main`. To pick up a newer `main`, clone it again
  and redo the changes above (herdr-powertools' `layouts/herdr-powertools.json` and munza's
  `estro/layouts/estro.json` show the same nodes).
- better-tabs has no Search button (Search opens with Cmd+Shift+F or the explorer's lens), so
  while it's open no button is lit.
- `main` itself is untouched; `cmd-shift-l` cycles back to it.
- The tab bar's `+` opens `herdgrid-new-menu` (`zen-new-menu` until 2026-12-10), a copy of Herdr's
  `new-menu` (0.1.21, Apache 2.0) kept in herdr-mods' `mods/` and linked here, because shipped mods are read-only. Its New worktree… opens
  the person's `herdtrees` dialog (props `{space, folder}`, 540 × 360, hint from the
  `mod.open:herdtrees` key) instead of the shipped `worktree` dialog: on 2026-12-09 the person
  found the `+` menu still opening Herdr's. Open worktree… is still Herdr's. Compare it with the
  shipped `new-menu` after Herdr upgrades.
- A space's menu in herdrail (`…` or right-click) opens `herdgrid-menu` (`zen-menu` until
  2026-12-10; its block's `menu` prop), a copy of Herdr's `menu`
  (0.1.21, Apache 2.0), kept and linked the same way: its New worktree opens `herdtrees` with
  `{space}` (the person hit Herdr's dialog there right after the `+` fix, 2026-12-09); Open and
  Remove worktree stay Herdr's. Only that menu uses the copy; pane and tab menus are still Herdr's
  `menu`. Compare it with the shipped `menu` after Herdr upgrades.

## Third-party mods

All of them are in herdr-mods' `mods/` since 2026-12-10 (before, in the dotfiles repo), linked
here, with their licenses and notices beside them (`mods/<source>.LICENSE`, `.NOTICE`).

From github.com/stefanoginella/herdr-powertools at commit 25cb4bc, copied unmodified, one folder
per package under `packages/`: `file-editor` and `editor-links` (both from
`packages/file-editor`), `file-explorer`, `git-diff`, `git-panel`, `go-to-file` and
`project-search`. Its `quick-actions` was removed on 2026-12-10, and `back-and-forward` on
2026-12-11: the person didn't want them, so don't bring them back on an update. To update, copy
the folders again from those packages and compare each package's `keys.json` with the sections
here. Herdr writes `jsconfig.json` and `gpui-kit.d.ts` into mod folders itself; ignore them when
diffing against upstream.

- git-panel runs `git fetch/pull/push` (with `GIT_TERMINAL_PROMPT=0`) and read-only `gh` queries.
  Its Write Commit Message button runs `claude -p` (Haiku, no tools, no session) with the staged
  diff and recent messages, only when pressed.
- project-search and go-to-file need `rg`; file-editor's PDF previews need Poppler.

From github.com/munza/herdr-mods at commit 35425e6, copied from `<name>/mods/<name>`, built for
Herdr 0.1.16 and checked on 0.1.21: `better-tabs`, `branch-pr` (and `branch-issue` until
2026-12-13), and since 2026-12-10 `better-alerts` (the person asked for desktop notifications).
All unmodified but better-alerts, whose `updateBadge` sets no Dock badge (`Local:`;
cria-dock-badge owns it, and `setBadge` is last-call-wins), and better-tabs, whose `+` opens
`herdgrid-new-menu` instead of `new-menu` (one `Local:` line in `views/tab-bar.js`, 2026-12-09)
and whose `buttonLabels: false` prop (`Local:` in `views/menu.js` and `views/arrangement.js`,
2026-12-10) draws toolbar buttons as icons and fits one per 36px instead of 100 (with `"auto"`,
since 2026-12-13, only while the named buttons don't all fit), and whose `bottomBorder: false`
prop (`Local:` in `views/tab-bar.js`, 2026-12-10) draws the bar without its bottom line.
`better-sidebar` was vendored too, with a `zen-menu` (now `herdgrid-menu`) space menu and compact
sizes the user asked for; on 2026-12-10 herdrail (a copy of it, in herdr-mods) replaced it and it
was removed. herdrail keeps those sizes as `Herdrail:` lines: rows in Herdr's own sidebar sizes,
28 for a space and 26 nested (upstream 30 / 28, and 30 for agent and tab rows), as a highlight 2px
shorter plus `.my(1)`: `rowHeight` 26 / 24, agent, tab and helper rows `.h(24).my(1)`. `Rail`
draws no tree line, only its 24px indent (the person asked to drop the lines on 2026-12-10),
`SIZE.group` 26 (30), and the Spaces/Agents bar is padded 4 / 4 / 2 (6 / 6 / 4). Their license and
notice are `mods/munza-herdr-mods.LICENSE` / `.NOTICE` in herdr-mods (herdr-powertools' are
`mods/herdr-powertools.*`).

- branch-pr runs a Go helper from its `bin/` (`herdr-pr`, a bridge to `gh`). The source is
  herdr-mods' `helpers/`; the binary is built into the mod's `bin/` and gitignored. herdr-mods'
  `install.sh` builds it; rebuild it after updating the mod (the dotfiles README has the
  command). munza's `helper/install` was left out: it copies mod folders into place, which would
  replace the links.
- branch-pr reads GitHub and, on a confirmed action, merges, closes, comments, resolves and
  re-requests reviews through `gh`. It starts or messages agents (`hc run`, `hc send`,
  `tab.new`) only when asked. branch-issue, the Linear Issues panel, was removed on 2026-12-13
  with its helper `herdr-linear`: it needs `LINEAR_API_KEY`, and the person's organization
  doesn't give one.
- better-tabs names unnamed tabs itself through `tab.rename` (agent title, program name, shell
  folder); tabs named by hand keep their names.
- herdrail (better-sidebar's code) runs `git`, `gh pr list/view` for the PR badges, and
  `hc machine`. Its
  packaged `cmd-shift-b` (toggle-panel) isn't bound: that needs a `{view: "panel-toggle"}` block,
  which this layout doesn't have.

From github.com/gsydler/herdr-cria at commit 382ec64, copied unmodified: `cria-dock-badge` (its
`dock-badge/mods/cria-dock-badge`), license and notice as `mods/herdr-cria.*` in herdr-mods. It
counts the terminals reporting `blocked` (agents waiting on the person, sub-agents included) and
puts the number on Herdr's Dock icon with `setBadge`, clearing it at zero or when a layout
without it shows. It runs no programs and touches no network or files. `setBadge` is
last-call-wins across mods, so don't add a second mod that sets the badge.

From github.com/werlang/herdr-usage-status at commit f599fa2 (MIT, `mods/herdr-usage-status.LICENSE`
in herdr-mods), copied unmodified: `usage-status`, a clone of Herdr's `workspace-status` (machine,
branch, agents, palette hint) with a usage gauge and a panel on click. The user approved its
credential use on 2026-12-09: every 5 minutes `usage.py` reads the Keychain item `Claude
Code-credentials` with `security` and sends the token only to
`https://api.anthropic.com/api/oauth/usage` (User-Agent `claude-code/…`), never storing it. Every
2 minutes it runs `opencode api GET /api/experimental/usage/limits`. Codex (`~/.codex/auth.json`),
Copilot and Antigravity (`agy`) find nothing on this Mac and stay hidden. Its herdr.dev and GitHub
fetches run only with the `mod-manager` mod, which isn't installed. The helpers write
`.cache-*.json` (usage numbers only) and `__pycache__` into the mod folder, gitignored in herdr-mods.
The folder must keep the name `usage-status`: `main.js` refers to `mods/usage-status/`. Patched
locally at the user's request: `render()` draws only the gauge, at the bar's right end, without
the machine, branch, agent count and palette hint upstream draws (the user found them duplicated),
and the popover anchors `bottom_right` (upstream `bottom_left`). Both lines say `Local:`.
Since 2026-12-10, at the person's request, the panel also names the signed-in account after
Claude, Codex and Copilot (`Local:` `account()` in `usage.py`, `codex-usage.py` and
`copilot-usage.mjs`, read on each run from `~/.claude.json`'s `oauthAccount.emailAddress`,
Codex's id token, and `~/.copilot/config.json`'s `last_logged_in_user` (a GitHub login),
never cached). OpenCode stores only API keys and Antigravity no account it could read.

From github.com/DnzzL/herdr-automations at commit 05e4629 (MIT, `mods/herdr-automations.LICENSE`
in herdr-mods), copied unmodified: `automations` (its `app/mods/automations`), a panel that runs
only the `herdr-automations` program and `hc templates`. The user approved the full install on
2026-12-09. The scheduler it drives lives outside the dotfiles: the source is cloned to
`~/Developer/repos/github/DnzzL/herdr-automations`, built from source into its `bin/` and linked
as `~/.local/bin/herdr-automations`, and the launchd agent `dev.dnzzl.herdr-automations` (in
`~/Library/LaunchAgents`) runs `daemon --standby` at login with `KeepAlive`, logging to
`~/.local/state/herdr/plugins/dnzzl.automations/daemon.log`. The plist holds a copy of the login
PATH, so `herdr-automations service install` again after a tool the runs need moves. The config is
`~/.config/herdr/plugins/config/dnzzl.automations/automations.yaml` with `backend: hc`, so runs
open in herdr-app; it is not tracked. A run makes a worktree (tendiz-app's post-checkout hook
then links its .env files and installs) and a space, then starts claude, codex or pi
interactively with the prompt. It stops at permission prompts unless the automation's
`agent_args` bypass them, which is the user's call per automation.

## herdr-mods

The person's public repo `~/Developer/repos/github/andostronaut/herdr-mods`
(github.com/andostronaut/herdr-mods) holds Herdgrid and every mod it runs. Since 2026-12-10 it
is laid out like herdr-t3 and herdr-powertools: the root is the layout (`layouts/herdgrid.json`
and `.svg`, `mods/` with the other authors' mods and their licenses, `helpers/`, `keys.json`,
`RECIPE.md`, `preview.png`), which herdr.dev lists as `herdr.dev/layouts/andostronaut/herdr-mods`
(repo topic `herdr-layout`), and each of the person's own mods keeps its folder,
`<name>/mods/<name>/` with its `RECIPE.md`, preview, README and keys, listed as
`herdr.dev/mods/andostronaut/herdr-mods--<name>` (topic `herdr-mod`). Its `install.sh --link`
links every mod folder here, copies the layout and builds the helpers. Keep each `RECIPE.md`
and README in step with the code. Previews show made-up data only: `scripts/demo/stage.sh`
restages Herdgrid's in a window of its own (its own core and app home under `/private/tmp`).
It is MIT, with the other authors' parts listed in `THIRD_PARTY_NOTICES.md`. Its `main` takes
verified commits only: changes go through a pull request, merged with
`gh pr merge --squash --admin`.

- `herdtrees`, titled Herdtrees (made 2026-12-09 as `new-worktree`, renamed `worktrees` the same
  day for more worktree features, back to `new-worktree` on 2026-12-10 when the person decided it
  is only for new worktrees and its status chips became `herdline`, then renamed Herdtrees the
  same day at the person's request; its palette entry and dialog still say New worktree): a New worktree dialog with four
  ways to make one, which the person asked for: Random (folder, and so space, a sea creature no worktree of the repo uses, as Orca
  does; branch = the creature with no prefix, as the person asked, or what's typed), Prefixed (folder = what's typed,
  branch = prefix + it), Manual (branch as typed, folder = Herdr's slug of it, like Herdr's
  dialog) and Branch (added 2026-12-09: a filtered list of local branches, marked when checked
  out in a worktree, and remote ones without a local copy; a remote pick gets `worktree add
  --track -b`, a checked-out one opens its worktree's space; `↻ fetch` runs `git fetch --all
  --prune`, the mod's only network use). The dialog is 540 × 360 in every mode, since a dialog
  keeps the size it opened with; the two menu copies pass that size. The prefix is `git config herdr.branchPrefix`, else gh's login (`andostronaut/`
  here), else none. The last mode is kept in shared state `herdtrees`. Opened by `cmd-shift-n`,
  the palette's New Worktree…, and the New worktree entries of the `+` menu and a space's menu
  (the herdgrid-* copies above). It runs `git`, `gh config get`, `test` and `sh`
  (another machine's home); `git worktree add` runs the repo's hooks (tendiz-app's
  post-checkout links .env files and installs), with 10 minutes for them. Create/remove
  scripts like Orca's were discussed and put off by the person (2026-12-09): they depend on
  spaces and need proper setup.
- `herdline`, titled Herdline (split out of `worktrees` on 2026-12-10 as `worktree-status`,
  renamed Herdline the same day at the person's request): the status-row chips for the
  focused pane's checkout: worktree, branch, ↑ ↓, changed, staged, conflicts, stashes. git
  runs read-only on the checkout's machine; no network. A PR chip (the host's logo and the
  number, opening the PR) was added on 2026-12-10 and removed the same day: the person finds
  the sidebar's PR badges (herdrail's, from better-sidebar) enough, so don't add PR info to the
  chips unasked.
- `herdrail`, titled Herdrail (2026-12-10): the person's own sidebar mod, asked for as "a Sidebar
  mod that groups" better-sidebar, over9k-sidebar and falcon-sidebar "while collapsed". It is
  this machine's better-sidebar (munza, 35425e6, Apache 2.0, LICENSE/NOTICE beside it) copied with
  its compact sizes (now `Herdrail:` comments), renamed, and a rail in `views/rail.js` that the
  lists view draws under 160px: a card per machine (falcon's idea), each space a colored letter
  square (over9k's) with its PR icon bottom left, needs-you count top right and a spinner bottom
  right (better-sidebar's facts), its agents' program icons beneath with their state, `+` on top
  and `»` at the bottom. The rail was written fresh: falcon-sidebar has no license, so none of
  its code is in it. The space menu is the block's `menu` prop (`herdgrid-menu` here; Herdr's `menu`
  without one). Expanded, it is better-sidebar exactly. The vendored better-sidebar was removed from
  dotfiles the same day, at the person's request. Expanded, a PR shows as its icon alone, no `#number`
  (the person asked, 2026-12-10, to save width; the tooltip has it, Cmd-click opens it).
  Since 2026-12-10, at the person's request, a chevron at a space row's right (after the PR
  icon) folds the space: its tabs and agents, and a main checkout's worktrees with theirs.
  Folded, it counts the hidden agents in the most urgent one's color; folds are kept in its
  localStorage `spaces.folded`, and next-agent keys skip hidden agents as for a folded machine.
  Its `demo` prop draws a made-up world in place of the real one (Herdgrid's preview runs it in
  the sidebar); with `pair` too, the expanded list and the rail side by side (Herdrail's own
  preview). A demo copy writes nothing.
- `herdshelf`, titled Herdshelf (2026-12-10, the person's "Artifacts panel"): the plans,
  notes, reviews, screenshots and reports agents wrote in the focused worktree, newest first:
  `.md .mdx .markdown`, images, `.html`, `.csv .tsv`, `.pdf` that git shows as new or changed,
  or added or changed on the branch since its merge base with origin's default branch, plus
  the ignored `.playwright-mcp/` screenshots. Read-only git and `date -r`; a click opens the
  file through `file-editor.open` like the Files panel. It reads when the focus moves, on a
  folder watch (this computer), and every 20 s while shown and the window visible.
- `herdpad`, titled Herdpad (2026-12-11, the person asked for a Pad panel: notes, as many as
  they like, an agent can get): the Pads button's panel (labelled Pad until the person asked for
  the plural on 2026-12-13) lists the person's notes, the same in every space, Markdown files in
  `~/.local/share/herdpad/` (pinned first, the latest pinned on top, then newest first, titled
  by their first heading). Global since 2026-12-12 at the person's choice: keeping them per
  space, then per worktree, then per repository each confused which notes showed where, and with
  Send a note needn't live where an agent works. Their notes then were moved there (tendiz-app's
  `11-12-2026.md`, dotfiles' `herdr-mods-features.md` and `setup-cloud-dev.md`) and the old
  `.herdpad/` folders went to the Trash. + Note writes one named by the date, day first
  (`12-12-2026.md`, then `-2`…), and opens it in file-editor; under the pointer a note has Send
  (a list of the open agents, the one in view first: a click gives that agent the note as a
  `[herdpad]` prompt with its full path through `hc send`, never `--force`; a blocked agent
  can't be picked), @ (copies `@<full path>`), Rename (heading written over what was read, file
  moved with `mv -n`, `file-editor.moved` so the editor follows), the pin (`.pins.json` beside
  the notes) and × twice (to the Trash, `trash`). This computer only.
- `herdcrew`, titled Herdcrew (2026-12-10, the person's idea: agents that talk with their pair):
  the Crews panel. `+ Crew` pairs picked agents (or a crew of more), labels them `crew=<name>`
  and sends each an introduction with the `crew` command
  (`~/.config/herdr-app/mods/herdcrew/crew`, Python: `context`, `status`, `peek`, `tell`,
  `reply`, `post`, `notes`, `who`, `inbox`; it finds the sender by `HC_TERMINAL_ID`). Shared
  context (2026-12-10, the person asked for it in full): `crew context` gives each mate's
  status, branch, changed files and ahead/behind (read-only git in the mate's checkout, from `hc
  ls`), a path changed in two checkouts and different in them (copies tools put in every
  worktree, like the `.claude/agents` links, don't count), the latest notes and messages; `crew
  status` says what an agent is on (shown under it in the panel, which also shows the latest two
  notes); `crew peek <mate>` is `hc read` on a crewmate only. None of these is delivered, so
  none costs a turn; the introduction asks agents to read the context first and set their
  status. Crews introduced before that don't know these commands. Notifications (2026-12-10, the
  person asked to be told when they need to act): a message held for their OK (marked `notified`
  in the log once told, so it's said once across windows and restarts) or a burst Hold brings
  one alert, a macOS notification through Better Alerts' HerdrAlerts.app while Herdr isn't in
  front (its helper got a `Local:` `{"command": …}` click target, so the click runs
  `herdcrew.open`; rebuild it with `helpers/better-alerts/build.sh` after changing main.swift),
  a toast while it is, nothing while the Crews panel shows; `herdcrew.open` (also the palette's
  Crews) selects and shows the panel. Crews start on Hold: an agent's message waits in the panel
  for Send; Auto skips that, and more than 12 messages in 10 minutes put a crew back on Hold.
  The engine block types messages with `hc send` only into an idle or done mate, never with
  `--force` (so never into a permission dialog). State: `~/.local/state/ herdcrew/`
  (`crews.json`, written by the panel; per crew `log-<id>.jsonl` and `notes-<id>.md`;
  `engine.json`, a lease only taken when there's something to deliver, so two windows don't both
  deliver). Agents on this computer only, one crew each.
- `herdawake`, titled Herdawake (2026-12-11, the person asked for Orca's keep-awake control at
  the end of the status bar, and for the name): a coffee cup, On or Off, and a dot that's green
  while it holds the computer awake. Its choice is the shared value `herdawake` `{on}` (it ships
  Off; turned On for the person the day it came); a click or `herdawake.toggle` (the palette's
  Keep the computer awake while agents work) flips it. While On and an agent is `working`, the
  engine runs `caffeinate -i -s` two minutes at a time, a new hold every minute, so a quit Herdr
  can't keep the computer awake past two minutes; Off ends them with `pkill -f` on the hold's
  whole command line, anchored (an unanchored `herdawake-hold` killed a test shell). A closed
  MacBook with no display still sleeps; only `pmset disablesleep` beats that, and it doesn't do
  it.
- `herdgrid-focus` (2026-12-10, in herdr-mods' `mods/`): `cmd-.` or the palette's Focus mode
  hides `sidebar`, `status-row` and `panel` and shows `sheet-left-margin`, keeping what it
  changed in shared `herdgrid-focus` to undo exactly that. The tab bar stays on purpose: macOS
  draws the window buttons in its corner, and without it they'd sit over the pane with nothing
  left to drag the window by.
- Better Alerts' notifier, `HerdrAlerts.app`, is built into herdr-mods'
  `mods/better-alerts/bin/` (gitignored) by `helpers/better-alerts/build.sh` (Xcode's
  `swiftc`). macOS asks once to allow notifications from "Herdr"; refused, alerts fall back to
  `osascript`. The demo stage leaves better-alerts out, so demo agents never post here.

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
- `global` `cmd-o` → Go to File, with Up/Down in `mod:go-to-file > Input`. `cmd-shift-left` /
  `cmd-shift-right` were Back and Forward's until 2026-12-11, and are unbound since.
- `global` `cmd-shift-n` → `mod.open:herdtrees` (was unbound; `mod.open:worktrees`, then
  `mod.open:new-worktree`, until 2026-12-10).
- `global` `cmd-.` → `herdgrid-focus.toggle` (2026-12-10; `cmd-shift-enter` is `pane.zoom`).
- Leave `alt-q` unbound: in this zsh, Alt+Q is `push-line` (Option acts as Alt on this
  keyboard layout). Quick Actions shipped with it until that mod was removed on 2026-12-10.
- `keys.json` has been edited, so Herdr no longer adds new default shortcuts to it on upgrade:
  add those by hand.

A mod command whose mod isn't installed fails with a toast ("unknown command"), as the search
lens did before `project-search` went in.

## Linear's Build

Since 2026-12-14 Linear's desktop app opens issues in this app (the person asked for it; their
organization gives no Linear API key). Work on issue → Custom script runs
`~/.linear/herdr-open.sh`, set in `~/.linear/coding-tools.json` (both tracked in the dotfiles
repo's `.linear/`, plain copies on this machine). It drives this app from outside: it reads
`herdr-app ls` and `hc ls --json` (the same terminal ids) to find the space that shows a
worktree, then runs `space.select`, or `space.new` (`folder`, `argv`, `task` and no `name`, so
the space takes its folder's name; its reply's `space` is the new space's id) with a `tab.new`
named `setup` (`focus: false`) running `pnpm install`. A worktree it makes comes from git, in
`worktrees.directory`, named from Herdtrees' `NAMES` as Herdtrees picks them. A change to those
commands or replies, or to Herdtrees' names, must be carried into the script; `--dry-run` shows
what a Build would do, and runs are logged in `~/Library/Logs/herdr-open.log`. The plan, with
what's left (related issues through Herdcrew), is the person's Pads note "Linear Herdr
Integration".
