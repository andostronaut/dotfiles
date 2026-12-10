<p align="center">
  <img
    src="./assets/banner.png"
    alt="dotfiles"
    style="width:100%;"
  />
</p>

## Configure NVIM Config

Go to the repo directory and use symlink for nvim config

```sh
ln -s $(pwd)/.config/nvim ~/.config/nvim
ln -s $(pwd)/.config/terminalizer ~/.config/terminalizer
```

See [Setup Neovim](#setup-neovim) for the full install, including the
requirements and the post-install steps needed to get a working editor.

## Setup Homebrew

Install homebrew as Package Manager for mac to able to use brew command, check the documentation [here](https://brew.sh/)

```sh
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

After installing Homebrew, do

```sh
brew bundle --file=Brewfile
```

## Configure Zed

Copy settings from zed [settings](.config/zed/settings.json) to .config/zed/settings.json

Or, using symlink to link directly the folder to your config

```sh
ln -s $(pwd)/.config/zed ~/.config
```

## Configure VSCode

Install VSCode from [here](https://code.visualstudio.com/) or using brew command for mac

```sh
brew install --cask visual-studio-code
```

Copy settings from vscode [settings](.config/vscode/settings.json) to VSCode Settings

Install all extensions that we needed with this command

```sh
cat .config/vscode/extensions.list | xargs -L 1 code --install-extension
```

## Configure Herdr

[Herdr](https://herdr.dev/) is a mouse-first, agent-aware terminal multiplexer.

### Relevant Files

- [.config/herdr/config.toml](.config/herdr/config.toml)

Install Herdr with Homebrew:

```sh
brew install herdr
```

Symlink the config file into place (herdr keeps its logs, sockets, and
`session.json` in `~/.config/herdr`, so symlink just the file, not the folder):

```sh
mkdir -p ~/.config/herdr
ln -sf $(pwd)/.config/herdr/config.toml ~/.config/herdr/config.toml
```

Reload a running server after edits with `prefix+shift+r`, or print the full
commented defaults with `herdr --default-config`.

## Herdr Plugins

Six plugins, declared in
[plugins.list](.config/herdr/plugins/config/herdr-lazy/plugins.list) and pinned
to commits in
[plugins.lock](.config/herdr/plugins/config/herdr-lazy/plugins.lock). Both files
are symlinked into `~/.config/herdr`, so `herdr-lazy sync` rebuilds the set on a
new machine.

| Plugin | What it does |
| --- | --- |
| hhdebb.herdr-radar | Agents card: project grouping, vendor logos, state by colour |
| herdr.auto-title | Names tabs and panes after the work in them |
| itisbryan/herdr-gh-checks | Current PR's CI, checks and merge state, in a pane |
| jmarbutt.spaces-pr-status | GitHub PR state beside each branch in the spaces card |
| herdr-lazy | Declarative plugin management, the two files above |
| persiyanov.reviewr | Comment on the agent's diff and send it back |

The agents card is herdr's own; the spaces card carries PR state. A run of plugins that each wanted a piece
of it — usage meters, quota bars, PR state, CPU/RAM, a full agents-list
replacement — were tried and removed; between them they fought over the same
three tables, and the result was busier and less readable than the default.

### Keys

Prefix is `ctrl+space`. Unlisted keys keep herdr's defaults.

| Key | Does |
| --- | --- |
| `prefix+shift+a` | Agents: active <-> recent (radar view flip) |
| `prefix+comma` | herdr-radar settings |
| `prefix+d` | reviewr: toggle review pane (d for diff) |
| `prefix+m` | gh-checks: PR CI, checks and merge (m for merge) |
| `prefix+shift+l` | herdr-lazy: manage plugins |

### auto-title needs a newer Go than mise pins

`go.mod` asks for `go 1.24`; `~/.config/mise/config.toml` pins `go = "1.21"`
and there are no prebuilt binaries, so the install builds from source. It works
anyway because `GOTOOLCHAIN` is `auto`, so Go 1.21 fetches a 1.24 toolchain on
demand — verified by building a `go 1.24` module, which produced `go1.24.0`.
If `GOTOOLCHAIN` is ever set to `local`, this install breaks.

Its settings are env vars in `~/.config/herdr-auto-title/config.env`, not here:
`HERDR_AUTO_TITLE_MAX_LENGTH` (50), `_BRANCH_MAX` (12, `0` hides branches),
`_POSITION` (tab index in front), `_POLL_MS` (500). It reads the file once at
startup, so `herdr plugin action invoke restart --plugin herdr.auto-title`
after editing. A tab or pane you rename yourself is left alone from then on.

### herdr-radar settings live outside this repo

Its knobs are in `$(herdr plugin config-dir hhdebb.herdr-radar)/config.toml`,
not here, so they survive `configure`:

| Key | Set to | Why |
| --- | --- | --- |
| `variant` | `"font"` | skips the `fc-match` probe and uses the icon font outright |
| `group_gap` | `false` | drops the blank row radar puts after each workspace's last pane |
| `follow_appearance` | `false` | stops radar switching herdr's theme with macOS light/dark: vesper is dark only, and each switch rewrote `config.toml` and broke its link |

Others worth knowing: `group_indent` (default 2), `show_tab`, and
`activity_fresh_minutes` / `activity_stale_minutes` (15 / 120), which decide
when a pane stops reading as fresh and starts reading as abandoned.

The icons need radar's patched font as ghostty's `font-family` — see
[.config/ghostty/config](.config/ghostty/config). Without a `font-family` set
at all, text and glyphs come from different fonts with different metrics and
the logos render misaligned. Ghostty loads fonts at process start, so a new
tab is not enough after changing it.

### Two things that bite

**Plugins that write herdr's config replace the symlink instead of writing
through it.** Every plugin that edits `config.toml` can turn
`~/.config/herdr/config.toml` into a regular file, silently detaching it from
this repo — edits here then do nothing and `git status` looks clean while the
live file differs. herdr-radar did it on a light/dark flip on 2026-11-16, until
`follow_appearance` was turned off; the same has happened to
`~/.claude/settings.json`. `scripts/install.sh --dry-run` shows it as a
"would back up" line. Diff before adopting anything: the live file may hold a
plugin's regressions rather than wanted changes, as it did that time (light
theme, and radar's own rows over the spaces card).

```sh
diff .config/herdr/config.toml ~/.config/herdr/config.toml
cp ~/.config/herdr/config.toml .config/herdr/config.toml   # only if its changes are wanted
rm ~/.config/herdr/config.toml
ln -s "$PWD/.config/herdr/config.toml" ~/.config/herdr/config.toml
```

**A plugin's `[[startup]]` block runs whether you use its output or not.**
gh-checks shipped one running `--sidebar`, a poller pushing `$ci_*` tokens for
a sidebar row we never added — a background process and per-space `gh` calls
for nothing visible. It is removed from the installed manifest under
`~/.config/herdr/plugins/github/herdr-gh-checks-*/`, with a `.bak` beside it.
A plugin update restores it, since the install directory is content-hashed.

**Check what a plugin actually publishes before trusting it.** `herdr pane get
<pane_id>` lists that pane's tokens; a plugin writing none is doing nothing for
you however its rows are configured.

## Herdr App

Herdr's desktop app (`herdr-app`) is a separate program from the multiplexer
above, with its own home in `~/.config/herdr-app`. It rewrites most of that
folder on every start (its `AGENTS.md`, the `.d.ts` files, the shipped layouts
and mods) and keeps its state there (`shared.json`, `view.json`, `data/`,
`layouts/.state/`), so only what is ours is tracked.
[install.sh](scripts/install.sh) links the mods and the notes (`--only herdr-app`
links just those); the three files
the app watches are copies instead (see below).

### Install with an agent

After installing Herdr and starting it once, tell an agent:

```text
Read ~/.config/herdr-app/AGENTS.md, then set up this herdr-app config: https://github.com/andostronaut/dotfiles#set-up-on-a-new-machine
```

It follows [Set up on a new machine](#set-up-on-a-new-machine) below, all but
the last step, which is yours. It links only herdr-app's files
(`scripts/install.sh --only herdr-app`), not the rest of these dotfiles.

### Relevant Files

- [keys.json](.config/herdr-app/keys.json): every shortcut, the mods' included; a copy
- [settings.json](.config/herdr-app/settings.json): font size, telemetry, each layout's options; a copy
- [layouts/herdr-zen.json](.config/herdr-app/layouts/herdr-zen.json): the window, the Herdr Zen layout; a copy
- [mods/](.config/herdr-app/mods): fifteen mods from herdr-powertools, munza/herdr-mods, herdr-cria, herdr-usage-status and herdr-automations, and zen-new-menu and zen-menu, copies of Herdr's `+` and space menus; linked
- new-worktree, herdline (Herdline) and herdrail (Herdrail), our own mods, live in [andostronaut/herdr-mods](https://github.com/andostronaut/herdr-mods); linked from its clone
- [helpers/](.config/herdr-app/helpers): Go source for the two mods' helper programs (below)
- [AGENTS.local.md](.config/herdr-app/AGENTS.local.md): setup notes, which Herdr's own `AGENTS.md` tells agents to read; linked

### Set up on a new machine

Herdr installed and started once, so `~/.config/herdr-app` exists. From a
clone of this repo at `~/Developer/repos/github/andostronaut/dotfiles`:

1. **Tools.** `brew bundle --file Brewfile` (ripgrep, Poppler and the rest), Go
   (`brew install go` or mise; any version, since `GOTOOLCHAIN=auto` fetches
   what the builds ask for) and `gh auth login`. The `claude` CLI is only for
   git-panel's commit messages.
2. **Links.** `scripts/install.sh --only herdr-app` links the mods and
   `AGENTS.local.md`, and nothing else; plain `scripts/install.sh` links the rest
   of these dotfiles too (zsh, Neovim, Ghostty…). Our own mods come from
   [herdr-mods](https://github.com/andostronaut/herdr-mods), linked from a
   clone beside this one:

   ```sh
   scripts/install.sh --only herdr-app
   git clone https://github.com/andostronaut/herdr-mods ~/Developer/repos/github/andostronaut/herdr-mods
   ~/Developer/repos/github/andostronaut/herdr-mods/install.sh --link
   ```

3. **The three copied files**, over the defaults Herdr wrote:

   ```sh
   cp .config/herdr-app/{keys,settings}.json ~/.config/herdr-app/
   cp .config/herdr-app/layouts/herdr-zen.json ~/.config/herdr-app/layouts/
   ```

4. **The Go helpers** of branch-pr and branch-issue ([Helpers](#helpers)):

   ```sh
   (cd .config/herdr-app/helpers/branch-pr && go build -trimpath -o ../../mods/branch-pr/bin/herdr-pr .)
   (cd .config/herdr-app/helpers/branch-issue && go build -trimpath -o ../../mods/branch-issue/bin/herdr-linear .)
   ```

5. **The Automations scheduler** ([Automations scheduler](#automations-scheduler)),
   at the commit its panel was checked against:

   ```sh
   git clone https://github.com/DnzzL/herdr-automations ~/Developer/repos/github/DnzzL/herdr-automations
   cd ~/Developer/repos/github/DnzzL/herdr-automations && git checkout 05e4629
   go build -trimpath -o bin/herdr-automations .
   ln -sf "$PWD/bin/herdr-automations" ~/.local/bin/herdr-automations
   herdr-automations service install
   ```

   Then `~/.config/herdr/plugins/config/dnzzl.automations/automations.yaml`
   must start with `backend: hc`; a new one is just that line and
   `automations: []`.
6. **Switch and check.** `herdr-app do layout.switch '{"name":"herdr-zen"}'`
   (which layout shows lives in Herdr's untracked `shared.json`), then
   `herdr-app check` each linked folder in `~/.config/herdr-app/mods/`, and
   `herdr-app status` must list no errors.
7. **Yours, not the agent's:** export `LINEAR_API_KEY` from a file this repo
   doesn't track, for branch-issue, and allow the Keychain prompt the first
   time usage-status reads Claude Code's token.

### Herdr Zen

The layout in use, `layouts/herdr-zen.json`, which Settings lists as "Herdr
Zen" (its root `title`; the file was `my-main.json` until 2026-12-09). A clone
of Herdr's `main` (0.1.21). Shipped layouts are read-only and replaced on every
start, so changing one means cloning it. The clone stops following `main`'s own
changes, but the shipped mods it still uses (the sidebar's top and footer)
update with Herdr. Its options in `settings.json` are under
`layouts.herdr-zen`. It differs from `main` in nine ways:

- root `title: "Herdr Zen"` and `link_handlers: ["editor-links"]`, so Cmd-click on a path in a terminal opens the editor
- the `tabs` block runs `better-tabs`, with Files, Changes, PRs, Issues and
  Automations buttons
- Herdr's Spaces and Agents lists are one `herdrail` block (our copy of
  better-sidebar, below), `view: "lists"`: Spaces and Agents tabs, with each
  space's tabs and agents beneath it, and Herdrail's rail when the sidebar
  folds. Herdr's "Search or run ⌘P" box went with its Spaces list; ⌘P
  still opens the picker
- the `files` block runs `file-explorer` instead of Herdr's own `files`
- the `changes` block runs `git-panel` instead of Herdr's own `changes`
- three more `panel-body` children, `pull-requests` (`branch-pr`),
  `linear-issues` (`branch-issue`) and `automations`, which better-tabs' PRs,
  Issues and Automations buttons open
- `project-search` twice: a `search` child of the `panel-body` stack, and a 0 px
  `search-keys` block at the end of `work` that handles its keys
- a 28 px `status-row` in place of `main`'s 8 px `work-bottom` margin, holding
  `herdline`'s chips (the focused worktree, its branch, ↑ ↓, changed,
  staged, stashes; filling the rest of the row), `back-and-forward` and,
  last, `usage-status`'s gauge
- a 0 px `dock-badge` block, the last in `work`, which keeps `cria-dock-badge`
  running

Being a modified copy of Herdr's layout, it falls under Herdr's Apache 2.0
license rather than this repo's MIT one.

### Mods

Vendored, each read in full before installing, from five repositories, with
each one's license (and notice, where it has one) copied beside the mods. All are
unmodified except better-sidebar's spacing and space menu, better-tabs' `+` and
usage-status's bar (below).

- [herdr-powertools](https://github.com/stefanoginella/herdr-powertools) at
  `25cb4bc`: [LICENSE](.config/herdr-app/mods/herdr-powertools.LICENSE),
  [NOTICE](.config/herdr-app/mods/herdr-powertools.NOTICE). back-and-forward
  is MIT, with its license in its own folder.
- [munza/herdr-mods](https://github.com/munza/herdr-mods) at `35425e6`:
  [LICENSE](.config/herdr-app/mods/munza-herdr-mods.LICENSE),
  [NOTICE](.config/herdr-app/mods/munza-herdr-mods.NOTICE). Built for Herdr
  0.1.16; checked on 0.1.21.
- [herdr-cria](https://github.com/gsydler/herdr-cria) at `382ec64`:
  [LICENSE](.config/herdr-app/mods/herdr-cria.LICENSE),
  [NOTICE](.config/herdr-app/mods/herdr-cria.NOTICE). Only its
  `dock-badge/mods/cria-dock-badge`.
- [herdr-usage-status](https://github.com/werlang/herdr-usage-status) at
  `f599fa2`, MIT: [LICENSE](.config/herdr-app/mods/herdr-usage-status.LICENSE).
- [herdr-automations](https://github.com/DnzzL/herdr-automations) at `05e4629`,
  MIT: [LICENSE](.config/herdr-app/mods/herdr-automations.LICENSE). Only its
  `app/mods/automations`; the scheduler it drives is below.

Only usage-status calls the network from its own code: every 5 minutes its
`usage.py` reads Claude Code's login token from the macOS Keychain and sends it
to Anthropic's usage endpoint alone, introducing itself as `claude-code`, and
it asks a local `opencode` for OpenCode Go's limits. Its Codex, Copilot and
Antigravity helpers find nothing on this Mac. It caches the numbers, never a
token, as `.cache-*.json` beside itself, which `.gitignore` leaves out. Once a
day it also reads herdr.dev's mods index and, without a token, GitHub's API for
mods whose published folder moved, to count updates for Herdr's Mods screen.

Everything else reaches the network through local programs. git-panel's
fetch, pull and push go through `git` and its GitHub marks through read-only
`gh`, and its Write Commit Message button sends the staged diff and recent
messages to the `claude` CLI (Haiku, no tools). The sidebar's PR badges
(herdrail, Better Sidebar's code) and branch-pr read GitHub through `gh`, and branch-pr can also merge, close,
comment and resolve through it, each after a confirmation. branch-issue reads
and writes Linear through its helper. cria-dock-badge runs nothing at all, and
automations only its scheduler's program and `hc templates`. The rest run
local tools (`git`, `rg`, `sh`, `hc`, `open`, `osascript`, Poppler
from the Brewfile, and headless Chrome for HTML previews).

| Mod | What it does |
| --- | --- |
| automations | Automations panel: scheduled agent prompts, what ran while you were away, run one now, pause them all |
| back-and-forward | Back / Forward through the tabs, panes and panels you visited, in the status row |
| better-sidebar | The Spaces list, with each space's branch and PR badge, and its tabs and agents beneath it. Kept, but out of Herdr Zen since 2026-12-10: herdrail, our copy of it, took its block |
| better-tabs | The tab bar: wrapping, draggable tabs that name themselves, and the panel buttons |
| branch-issue | Issues panel: the branch's Linear issues, their state, comments and worktrees |
| branch-pr | PRs panel: the branch's and repo's pull requests, checks, comments, files, merge and close |
| cria-dock-badge | The number of agents waiting on you (sub-agents too), on Herdr's Dock icon |
| file-editor | Editor pane beside the terminal: tabs, two sides, previews of Markdown, images, PDF, CSV, SVG and HTML |
| editor-links | Cmd-click on a path in a terminal opens it in file-editor |
| file-explorer | The Files panel: file-type icons, git marks, drag to move, right-click file actions |
| git-diff | Diff pane for the working tree, commits, branches and a file's history; stages single hunks |
| git-panel | The Changes panel: commit graph, stage and commit, fetch, pull and push, GitHub checks |
| go-to-file | Fuzzy file finder; `name:12` opens at a line |
| project-search | Search and replace across the project with ripgrep, in the same panel |
| usage-status | A usage gauge at the right end of the status bar (Claude's 5-hour and 7-day limits), with a panel on click |
| zen-new-menu | The tab bar's `+` menu: Herdr's own `new-menu` (Terminal, agents, New space, worktrees), with New worktree… opening new-worktree |
| zen-menu | A space's menu (herdrail's `…` or right-click): Herdr's own `menu`, with New worktree opening new-worktree |
| new-worktree | Ours, from herdr-mods: New worktree four ways, Random (a sea creature, Orca style), Prefixed (`andostronaut/<name>`), Manual, or Branch (a local or remote branch from a list) |
| herdline | Ours, from herdr-mods: Herdline, the status chips at the left of the status row (worktree, branch, ↑ ↓, changed, staged, stashes) |
| herdrail | Ours, from herdr-mods: Herdrail, the sidebar's spaces and agents. Expanded it is better-sidebar (its copy, with the changes below); folded, a rail with a card per machine, each space a colored letter square with its PR, needs-you count and spinner, and its agents' icons beneath |

new-worktree, herdline and herdrail are the mods written here, and they live in
their own repo, [andostronaut/herdr-mods](https://github.com/andostronaut/herdr-mods),
laid out for herdr.dev/mods (mod, `RECIPE.md`, preview, keys). This Mac links
`~/.config/herdr-app/mods/new-worktree`, `herdline` and `herdrail` to its clone at
`~/Developer/repos/github/andostronaut/herdr-mods` (`./install.sh --link`
there), so edit them in that clone. `cmd-shift-n` or the palette's "New
Worktree…" opens new-worktree, in the mode used last (Tab switches):

- Random: the folder, and so the space, is a sea creature none of the repo's
  worktrees uses (↻ for another), and so is the branch, with no prefix (or
  the branch you type, as typed)
- Prefixed: what you type names the folder; the branch is `andostronaut/<name>`
- Manual: the branch as typed, the folder named after it, like Herdr's dialog
- Branch: pick a local branch, or a remote one (it gets a local branch tracking
  it), from a filtered list; ↻ fetch brings in new remote branches first. One
  already checked out opens its worktree's space instead

The prefix is gh's login unless `git config herdr.branchPrefix` says
otherwise. Folders go under Herdr's `worktrees.directory`. Herdr's own "New
worktree…" entries (the tab bar's `+`, a space's menu) still open Herdr's
dialog.

To update one, copy its runtime folder from a newer commit of its repository
over the folder here (`packages/<package>/mods/<mod>` in herdr-powertools,
`<mod>/mods/<mod>` in munza/herdr-mods, `dock-badge/mods/cria-dock-badge` in
herdr-cria, `mods/usage-status` in herdr-usage-status, `app/mods/automations`
in herdr-automations), read the diff, merge
any change to the package's `keys.json` by hand, then run
`herdr-app check ~/.config/herdr-app/mods/<mod>`.

better-sidebar carries one local change, for a compact list: Herdr's own
sidebar sizes (28 px for a space, 26 for the rows beneath it, 26 + 4 for a
group header) instead of its 30 / 28 / 30 + 4. Each row's highlight is 2 px
shorter than the row, with 1 px above and below, so lit rows don't touch; the
tree lines' corner sits at the row middle (13); and the Spaces and Agents tabs
have 4 / 4 / 2 px round them instead of 6 / 6 / 4. Every changed line in its `views/` says `Local:` with the
upstream value; put them back after updating it. herdrail carries the same
sizes as its own (`Herdrail:` comments).

usage-status carries one too: its block draws only the gauge, without the
Herdr status line upstream puts round it (machine, branch, agent count and
palette hint, which the sidebar and tab bar already show), and its panel
anchors `bottom_right` instead of `bottom_left`, opening leftward from the
bar's right end. Both are in `render()` and say `Local:`.

better-tabs' `+` opens zen-new-menu instead of Herdr's `new-menu` (one line in
`views/tab-bar.js`, `Local:`). zen-new-menu is Herdr's `new-menu` as shipped
with 0.1.21 (Apache 2.0, like the layout), copied because shipped mods are
read-only, with one `Local:` change: its New worktree… opens new-worktree, with
`cmd-shift-n` as its hint, instead of Herdr's `worktree` dialog (asked for on
2026-12-09). Open worktree… is still Herdr's. It no longer follows Herdr's
updates to `new-menu`: compare it with `~/.config/herdr-app/mods/new-menu`
after an upgrade.

herdrail's space menu (a space's `…` or right-click) opens zen-menu instead
of Herdr's `menu`, through its block's `"menu": "zen-menu"` prop (the vendored
better-sidebar still does it with one `Local:` line in `views/spaces.js`), for
the same reason: zen-menu is Herdr's `menu` as shipped with 0.1.21, whose New
worktree opens new-worktree for that space; Open and Remove worktree are still
Herdr's, and pane and tab menus still use Herdr's `menu`. Compare it with
`~/.config/herdr-app/mods/menu` after an upgrade.

### Helpers

branch-pr and branch-issue run a small Go program from their folder's `bin/`,
a bridge to `gh` and to Linear's API respectively. The source is in
[helpers/](.config/herdr-app/helpers) (standard library only); the binaries are
gitignored, so build them on a new machine and after updating either mod.
They ask for Go 1.23, which mise's 1.21 fetches by itself since `GOTOOLCHAIN`
is `auto`:

```sh
(cd .config/herdr-app/helpers/branch-pr && go build -trimpath -o ../../mods/branch-pr/bin/herdr-pr .)
(cd .config/herdr-app/helpers/branch-issue && go build -trimpath -o ../../mods/branch-issue/bin/herdr-linear .)
```

branch-issue needs `LINEAR_API_KEY`, a personal key from
<https://linear.app/settings/api>, exported in the shell. Its helper reads it
from Herdr's environment or, failing that, from a login shell. Keep it in a
file this repo doesn't track; the Issues panel says what's missing until then.
munza's own installer (`helper/install`) is left out on purpose: it copies the
mod folders into place, which would replace the links.

### Automations scheduler

The Automations panel is the face of
[herdr-automations](https://github.com/DnzzL/herdr-automations), a Go scheduler
that lives outside this repo:

- **Program:** cloned to `~/Developer/repos/github/DnzzL/herdr-automations`
  (`05e4629`), built there with `go build -trimpath -o bin/herdr-automations .`
  (it asks for Go 1.26, which mise's Go fetches by itself), and linked as
  `~/.local/bin/herdr-automations`, where the panel looks for it.
- **Service:** `herdr-automations service install` wrote the launchd agent
  `~/Library/LaunchAgents/dev.dnzzl.herdr-automations.plist`: `daemon
  --standby`, at login, restarted if it stops, logging to
  `~/.local/state/herdr/plugins/dnzzl.automations/daemon.log`. The plist keeps
  a copy of the login shell's PATH, so run `service install` again after
  moving a tool the runs need. `service uninstall` stops it.
- **Config:** `~/.config/herdr/plugins/config/dnzzl.automations/automations.yaml`,
  with `backend: hc` so runs open in this app. The panel edits it; it is not
  tracked here.

Each run makes a git worktree and a new space, then starts its agent
interactively with the prompt, so it stops at permission prompts like any
agent unless that automation's `agent_args` say otherwise. On a new machine:
clone, build and link as above, `herdr-automations service install`, and put
`backend: hc` at the top of the config.

### Keys

The global ones take the key from terminal programs too.

| Key | Does |
| --- | --- |
| `cmd-z` | Undo the last file move, rename or Trash in Files (for 5 minutes) |
| `cmd-shift-f` | Toggle Search and Files; in the editor, search the project for the selection |
| `f4` / `shift-f4` | Next / previous search match |
| `cmd-shift-left` / `cmd-shift-right` | Back / forward through visited tabs, panes and panels |
| `cmd-o` | Go to File |
| `cmd-shift-n` | New worktree: Random, Prefixed, Manual or Branch (new-worktree) |
| `cmd-alt-c` / `cmd-alt-shift-c` | Copy the selected file's path / relative path (Files) |

The editor's own keys (save, find, Markdown formatting, sides) are in the
`mod:file-editor` sections. Inside the editor, `cmd-w`, `cmd-d`, `cmd-shift-d`,
`cmd-b` and `cmd-/` work on the text instead of closing the tab, splitting,
toggling the sidebar and opening help.

### Copies for what the app watches, links for the rest

Unlike herdr's plugins, the app writes through links: its own saves and the
file editor's follow the symlink and land in this repo. But it applies a
change only when it sees its own folder change, and a write behind a link
lands in this repo instead, so it catches up on a periodic re-check. Measured
2026-12-08, a `font_size` change took 4.6 to 10.3 s through the link, against
0.1 s as a plain file. So the three files it watches and applies are plain
files there and copies here, refreshed by hand. From this repo's root:

```sh
# what changed in the app since the last record
for f in keys.json settings.json layouts/herdr-zen.json; do
  cmp -s ~/.config/herdr-app/$f .config/herdr-app/$f || echo "changed: $f"
done

# record those changes
cp ~/.config/herdr-app/{keys,settings}.json .config/herdr-app/
cp ~/.config/herdr-app/layouts/herdr-zen.json .config/herdr-app/layouts/

# seed a new machine
mkdir -p ~/.config/herdr-app/layouts
cp .config/herdr-app/{keys,settings}.json ~/.config/herdr-app/
cp .config/herdr-app/layouts/herdr-zen.json ~/.config/herdr-app/layouts/
```

The mods stay linked: they only change when updated from upstream. But a mod
that is on screen doesn't pick up edits behind the link at all, until it
starts again: reopen it, change its block's props, or `herdr-app do
app.restart`. Three more things the app does:

- Its saves don't agree on how to write whole numbers (`1` or `1.0`), so a
  recorded `settings.json` can show diffs that change nothing.
- It writes `jsconfig.json` and `gpui-kit.d.ts` into every mod folder, which
  `.gitignore` leaves out.
- Its escape hatch, `ctrl-alt-shift-escape`, renames the shown layout and
  `keys.json` to `*.reset-<time>`. Afterwards, rename them back or copy them
  from this repo.

## Shared Themes

Herdr, Ghostty and Neovim each have to be told the theme separately, and each
names it differently. All three are on `vesper` today.

herdr-radar rewrites herdr's `[theme] name` on every `configure` and every
light/dark flip, taking it from `dark_name` and falling back to a hardcoded
`catppuccin` when that is unset — which is how herdr silently drifted off the
shared theme once already. `dark_name` in
[config.toml](.config/herdr/config.toml) is what pins it.

| Tool | File | Key |
| --- | --- | --- |
| Herdr | [.config/herdr/config.toml](.config/herdr/config.toml) | `[theme] name` |
| Ghostty | [.config/ghostty/config](.config/ghostty/config) | `theme` |
| NvChad | [.config/nvim/lua/chadrc.lua](.config/nvim/lua/chadrc.lua) | `M.base46.theme` |

Herdr is the bottleneck — it ships 17 built-in themes against Ghostty's 463 and
base46's 95. These nine are the ones where all three ports really are the same
palette, checked against the theme files rather than the names:

| Herdr | Ghostty | NvChad | |
| --- | --- | --- | --- |
| `kanagawa` | `Kanagawa Wave` | `kanagawa` | dark |
| `tokyo-night` | `TokyoNight Night` | `tokyonight` | dark |
| `gruvbox` | `Gruvbox Dark` | `gruvbox` | dark |
| `one-dark` | `Atom One Dark` | `onedark` | dark |
| `solarized` | `iTerm2 Solarized Dark` | `solarized_dark` | dark |
| `catppuccin-latte` | `Catppuccin Latte` | `catppuccin-latte` | light |
| `gruvbox-light` | `Gruvbox Light` | `gruvbox_light` | light |
| `solarized-light` | `iTerm2 Solarized Light` | `solarized_light` | light |
| `rose-pine-dawn` | `Rose Pine Dawn` | `rosepine-dawn` | light |

`kanagawa` is the cleanest of the darks — Ghostty's Kanagawa Wave and base46's
`kanagawa` agree exactly on background (`#1f1f28`), foreground (`#dcd7ba`) and
both blues.

### Named in all three, but not the same palette

These resolve everywhere, so nothing errors — the ports just drew different
colors. Worth knowing before assuming a name match is a match.

| Theme | Where it breaks |
| --- | --- |
| `vesper` | Ghostty's normal ANSI 1-6 are byte-identical to its unrelated `Mellow` theme. Background and brights do match |
| `catppuccin` | base46's port is pre-1.0 — 6 of 10 core slots are stale, including the background (`#1e1d2d` vs `#1e1e2e`). Use `catppuccin-latte` |
| `nord` | base46 maps both red and yellow to `#88c0d0`, so Nord's Aurora red and yellow never paint a token |
| `one-light` | Ghostty's `Atom One Light` has its cyan slot byte-identical to green (`#3f953a`). base46's is the correct one |
| `dracula` | base46 has no plain `dracula`, only `chadracula`, a self-declared modified version carrying neither `#ff5555` nor `#6272a4` |
| `rose-pine` | base46's `base_30` invents hues, including a green borrowed from catppuccin. The `-dawn` variant is clean |

`tokyo-night-day` and `kanagawa-lotus` exist in Herdr and Ghostty but have no
base46 counterpart at all, in any variant.

### Re-deriving the lists

The three sources, if a version bump changes what is on offer:

```sh
herdr --default-config | grep -A3 "Built-in themes"
ghostty +list-themes --plain
ls ~/.local/share/nvim/lazy/base46/lua/base46/themes/
```

## Setup Neovim

The config is [NvChad](https://nvchad.com) **v2.5**, built on the official
[NvChad/starter](https://github.com/NvChad/starter) template. NvChad itself is
pulled in as a plugin pinned to branch `v2.5`, so this repo only carries the
config layered on top of it — your customisations live in `lua/plugins/init.lua`
and `lua/configs/`.

### Relevant Files

- [.config/nvim](.config/nvim)

### Setup Requires

- True Color Terminal Like: [Ghostty](https://ghostty.org/) or [iTerm2](https://iterm2.com/)
- [Neovim](https://neovim.io/) (Version 0.11 or Later)
- [Nerd Font](https://www.nerdfonts.com/) - I use Meslo Nerd Font. Avoid fonts ending in `Mono`, their icons render too narrow
- [tree-sitter CLI](https://github.com/tree-sitter/tree-sitter) - required by nvim-treesitter to build parsers
- [Ripgrep](https://github.com/BurntSushi/ripgrep) - For Telescope Fuzzy Finder
- XCode Command Line Tools - provides the C compiler and `make` used to build parsers

Install Deps with Homebrew:

```sh
brew install --cask ghostty

brew install node vim neovim tree-sitter-cli git fd ripgrep lazygit lua luajit
```

> The `tree-sitter` formula is the parsing *library*. The `tree-sitter` binary
> Neovim needs comes from `tree-sitter-cli`.

For XCode Command Line Tools do:

```bash
xcode-select --install
```

Optional deps

```sh
brew install lsd eza tree
```

If you have already installed vim, create a symbolic link to map directly neovim with vim

```sh
ln -s $(which nvim) /opt/homebrew/bin/vim
```

### Install

Symlink the config into place, then launch Neovim:

```sh
ln -s $(pwd)/.config/nvim ~/.config/nvim

nvim
```

On first launch `lazy.nvim` bootstraps itself, installs the plugin set, and
compiles the base46 theme cache. Let it finish before doing anything else.

### Post Install

Run these inside Neovim to get a fully functional editor:

| Command | What it does |
| --- | --- |
| `:Lazy sync` | Install and update plugins. Also how you update later |
| `:TSInstallAll` | Install the treesitter parsers |
| `:Mason` | LSP / formatter / linter installer. Press `i` on a package to install it |

> NvChad v2.5 has **no `:MasonInstallAll`** command. The NvChad docs still
> mention it, but it was removed. Use `:Mason` or `:MasonInstall <package>`.

### Troubleshooting

**`E5113: cannot open .../base46/defaults` on startup.** The theme cache was
never compiled, which happens when state from another Neovim distro is still
sitting in the shared data directories — an existing `lazy.nvim` there makes the
bootstrap skip itself. Clear the state and relaunch:

```sh
rm -rf ~/.local/share/nvim ~/.local/state/nvim ~/.cache/nvim

nvim
```

**Icons show as boxes or question marks.** The terminal font is not a Nerd Font,
or it is a `Mono` variant. Switch to a full Nerd Font build.

**A server is rejected from `ensure_installed`.** LSP names in the mason
config are lspconfig names, and upstream renames them from time to time —
`tsserver` became `ts_ls`, `volar` became `vue_ls`. Check the current name with
`:Mason`. Some servers have no mason package at all (`dartls` ships inside the
Dart SDK, `rustfmt` comes from rustup).

## Setup Terminalizer

Install Terminalizer from NPM

```sh
npm install -g terminalizer
```

## Uninstall nvim

Removing all four paths gives you a clean slate. Leaving state behind in
`~/.local/share/nvim` is what causes the bootstrap to silently skip itself:

```sh
# Linux / Macos (unix)
rm -rf ~/.config/nvim
rm -rf ~/.local/share/nvim
rm -rf ~/.local/state/nvim
rm -rf ~/.cache/nvim

# Windows
rd -r ~\AppData\Local\nvim
rd -r ~\AppData\Local\nvim-data
```

## License

[MIT](LICENSE)
