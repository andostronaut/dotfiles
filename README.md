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
`layouts/.state/`), so only what is ours is tracked. The window is
[Herdgrid](https://github.com/andostronaut/herdr-mods#herdgrid), a layout
published with every mod it runs from
[andostronaut/herdr-mods](https://github.com/andostronaut/herdr-mods); this
repo keeps the keys, the settings and the notes. [install.sh](scripts/install.sh)
links the notes (`--only herdr-app` links just those); the two files the app
watches are copies instead (see below).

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
- [AGENTS.local.md](.config/herdr-app/AGENTS.local.md): setup notes, which Herdr's own `AGENTS.md` tells agents to read; linked
- [.linear/](.linear): Linear's Custom script, which opens an issue in Herdr in its own worktree ([Build from Linear](#build-from-linear)); linked by `scripts/install.sh`
- From the [herdr-mods](https://github.com/andostronaut/herdr-mods) clone at
  `~/Developer/repos/github/andostronaut/herdr-mods`: the layout,
  `layouts/herdgrid.json` with its Settings card `herdgrid.svg`, copied; every
  mod it runs, linked (ours from `<mod>/mods/<mod>`, the other authors' from
  `mods/`); and `helpers/`, the Go source of two mods' helper programs

### Set up on a new machine

Herdr installed and started once, so `~/.config/herdr-app` exists. From a
clone of this repo at `~/Developer/repos/github/andostronaut/dotfiles`:

1. **Tools.** `brew bundle --file Brewfile` (ripgrep, Poppler and the rest), Go
   (`brew install go` or mise; any version, since `GOTOOLCHAIN=auto` fetches
   what the builds ask for) and `gh auth login`. The `claude` CLI is only for
   git-panel's commit messages.
2. **Herdgrid and its mods.** herdr-mods' `install.sh --link` builds the Go
   helper of branch-pr and Better Alerts' notifier (with
   Xcode's `swiftc`), links every mod to its clone, copies the layout and checks
   each mod:

   ```sh
   git clone https://github.com/andostronaut/herdr-mods ~/Developer/repos/github/andostronaut/herdr-mods
   ~/Developer/repos/github/andostronaut/herdr-mods/install.sh --link
   ```

3. **The notes and the two copied files.** `scripts/install.sh --only herdr-app`
   links `AGENTS.local.md` and nothing else; plain `scripts/install.sh` links
   the rest of these dotfiles too (zsh, Neovim, Ghostty…). Then the copies,
   over the defaults Herdr wrote:

   ```sh
   scripts/install.sh --only herdr-app
   cp .config/herdr-app/{keys,settings}.json ~/.config/herdr-app/
   ```

4. **The Automations scheduler** ([Automations scheduler](#automations-scheduler)),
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
5. **Switch and check.** `herdr-app do layout.switch '{"name":"herdgrid"}'`
   (which layout shows lives in Herdr's untracked `shared.json`), then
   `herdr-app status` must list no errors.
6. **Yours, not the agent's:** allow the Keychain prompt the first time
   usage-status reads Claude Code's token; allow notifications from Herdr
   when macOS asks at Better Alerts' first one; and in Linear, turn on Custom
   script for [Build from Linear](#build-from-linear).

### Herdgrid

The layout in use, which Settings lists as "Herdgrid": Herdr's `main` (0.1.21)
cloned and rebuilt around git work and agents, with Herdrail for a sidebar, a
tab bar opening Files, Changes, PRs and Automations panels (among others), and a
status row. It was `my-main.json` until 2026-12-09 and Herdr Zen
(`herdr-zen.json`) until 2026-12-10, when it moved to herdr-mods under its new
name. herdr-mods' [README](https://github.com/andostronaut/herdr-mods#readme)
and [RECIPE.md](https://github.com/andostronaut/herdr-mods/blob/main/RECIPE.md)
describe it node by node, and every mod in it. Its options in `settings.json`
are under `layouts.herdgrid`. As a modified copy of Herdr's layout, it falls
under Herdr's Apache 2.0 license.

The layout file is a copy (below): change
`~/.config/herdr-app/layouts/herdgrid.json`, where it applies at once, then
copy it to the clone and publish it from there. The clone's
`scripts/demo/stage.sh` restages its preview with made-up projects.

### Mods

All from the herdr-mods clone, linked, so edit them there. herdtrees
(Herdtrees), herdline, herdrail, herdshelf (Herdshelf, the Artifacts panel),
herdcrew (Herdcrew, the Crews panel: agents that share their context and
message each other), herdpad (Herdpad, the Pads panel: your notes),
herdawake (Herdawake, keep-awake while agents work) and
herdgrid-focus (focus mode) are ours. The rest are vendored there with their
licenses: herdr-powertools' file-explorer, git-panel, git-diff, project-search,
go-to-file, file-editor and editor-links; munza's
better-tabs, branch-pr and better-alerts (desktop notifications;
its Dock badge is left to cria-dock-badge); herdr-cria's cria-dock-badge;
herdr-usage-status' usage-status; herdr-automations' automations; and
herdgrid-new-menu and herdgrid-menu, copies of Herdr's `new-menu` and `menu`
whose New worktree opens herdtrees. herdr-mods' README says what each does,
and its RECIPE.md what each runs and sends.

On this Mac, usage-status reads Claude Code's token from the Keychain
(approved on 2026-12-09) and asks a local `opencode` for OpenCode Go's limits;
its Codex, Copilot and Antigravity helpers find nothing here, and without the
optional `mod-manager` mod it never checks herdr.dev or GitHub for updates.

`cmd-shift-n`, the palette's "New Worktree…", the tab bar's `+` (New
worktree…) and a space's menu (New worktree) open Herdtrees, in the mode
used last (Tab switches):

- Random: the folder, and so the space, is a sea creature none of the repo's
  worktrees uses (↻ for another), and so is the branch, with no prefix (or
  the branch you type, as typed)
- Prefixed: what you type names the folder; the branch is `andostronaut/<name>`
- Manual: the branch as typed, the folder named after it, like Herdr's dialog
- Branch: pick a local branch, or a remote one (it gets a local branch tracking
  it), from a filtered list; ↻ fetch brings in new remote branches first. One
  already checked out opens its worktree's space instead

The prefix is gh's login unless `git config herdr.branchPrefix` says
otherwise. Folders go under Herdr's `worktrees.directory`.

To update a vendored mod, copy its runtime folder from a newer commit of its
repository over the one in herdr-mods' `mods/` (`packages/<package>/mods/<mod>`
in herdr-powertools, `<mod>/mods/<mod>` in munza/herdr-mods,
`dock-badge/mods/cria-dock-badge` in herdr-cria, `mods/usage-status` in
herdr-usage-status, `app/mods/automations` in herdr-automations), read the
diff, keep the `Local:` lines, merge any change to the package's `keys.json`
by hand, then run `herdr-app check ~/.config/herdr-app/mods/<mod>`. After a
Herdr upgrade, compare herdgrid-new-menu and herdgrid-menu with
`~/.config/herdr-app/mods/new-menu` and `menu`.

### Helpers

branch-pr runs a small Go program from its folder's `bin/`, a bridge to `gh`. The source is
herdr-mods' `helpers/` (standard library only); the binary is gitignored there, and its
`install.sh` builds it when Go is installed. It asks for Go 1.23, which mise's 1.21 fetches by
itself since `GOTOOLCHAIN` is `auto`. After updating the mod, from the clone:

```sh
(cd helpers/branch-pr && go build -trimpath -o ../../mods/branch-pr/bin/herdr-pr .)
```

branch-issue (the Linear Issues panel) was removed on 2026-12-13: it needs a personal Linear API
key, and the person's organization doesn't give one.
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

### Build from Linear

In Linear's desktop app, **Work on issue → Custom script** (the issue's Build menu) runs
[herdr-open.sh](.linear/herdr-open.sh), as [coding-tools.json](.linear/coding-tools.json)
tells it, with the issue's ID, Linear's branch name, its prompt and the repository's folder. It
needs no Linear API key. The issue's worktree is the one whose branch holds the issue ID:

- with a space in Herdr, Build shows that space;
- without one, Build opens a space there, Claude starting on Linear's prompt;
- with no worktree yet, Build makes it first, in a folder named after a random sea creature as
  Herdtrees names them, in Herdr's `worktrees.directory` (`~/.herdr/worktrees/<repo>/`), on
  Linear's branch (the local one, origin's, or a new one from the fetched default branch), and
  opens its space with a `setup` tab beside the agent that runs `pnpm install`.

It never changes the main checkout, and never deletes or forces anything: when git refuses (the
branch is in the main checkout, in a Claude temporary worktree, or held by a worktree whose
folder is gone) it stops with a notification that says why. `--dry-run` shows what a Build would
do, and each run is logged in `~/Library/Logs/herdr-open.log`:

```sh
LINEAR_ISSUE_IDENTIFIER=PRO-1234 LINEAR_ISSUE_BRANCH_NAME=you/pro-1234-fix \
  LINEAR_WORK_DIR="$HOME/Developer/repos/github/tendiz/tendiz-app" ~/.linear/herdr-open.sh --dry-run
```

To set it up, put both files in `~/.linear/` (`scripts/install.sh` links them) and turn on
**Custom script** in Linear's Settings → Code & reviews → Configure coding tools. Linear passes
the script only the variables its `env` lists.

### Keys

The global ones take the key from terminal programs too.

| Key | Does |
| --- | --- |
| `cmd-z` | Undo the last file move, rename or Trash in Files (for 5 minutes) |
| `cmd-shift-f` | Toggle Search and Files; in the editor, search the project for the selection |
| `f4` / `shift-f4` | Next / previous search match |
| `cmd-o` | Go to File |
| `cmd-shift-n` | New worktree: Random, Prefixed, Manual or Branch (Herdtrees) |
| `cmd-.` | Focus mode: hide the sidebar, status row and panel, and bring them back |
| `cmd-alt-c` / `cmd-alt-shift-c` | Copy the selected file's path / relative path (Files) |

The editor's own keys (save, find, Markdown formatting, sides) are in the
`mod:file-editor` sections. Inside the editor, `cmd-w`, `cmd-d`, `cmd-shift-d`,
`cmd-b` and `cmd-/` work on the text instead of closing the tab, splitting,
toggling the sidebar and opening help.

### Copies for what the app watches, links for the rest

Unlike herdr's plugins, the app writes through links: its own saves and the
file editor's follow the symlink and land in the repo. But it applies a
change only when it sees its own folder change, and a write behind a link
lands in the repo instead, so it catches up on a periodic re-check. Measured
2026-12-08, a `font_size` change took 4.6 to 10.3 s through the link, against
0.1 s as a plain file. So the files it watches and applies are plain files
there and copies elsewhere, refreshed by hand: `keys.json` and `settings.json`
here, the layout in herdr-mods. From this repo's root:

```sh
m=~/Developer/repos/github/andostronaut/herdr-mods

# what changed in the app since the last record
for f in keys.json settings.json; do
  cmp -s ~/.config/herdr-app/$f .config/herdr-app/$f || echo "changed: $f"
done
cmp -s ~/.config/herdr-app/layouts/herdgrid.json $m/layouts/herdgrid.json || echo "changed: herdgrid.json"

# record those changes (the layout is then published from herdr-mods)
cp ~/.config/herdr-app/{keys,settings}.json .config/herdr-app/
cp ~/.config/herdr-app/layouts/herdgrid.json $m/layouts/

# seed a new machine (herdr-mods' install.sh copies the layout)
cp .config/herdr-app/{keys,settings}.json ~/.config/herdr-app/
```

The mods stay linked to the herdr-mods clone. But a mod
that is on screen doesn't pick up edits behind the link at all, until it
starts again: reopen it, change its block's props, or `herdr-app do
app.restart`. Three more things the app does:

- Its saves don't agree on how to write whole numbers (`1` or `1.0`), so a
  recorded `settings.json` can show diffs that change nothing.
- It writes `jsconfig.json` and `gpui-kit.d.ts` into every mod folder, which
  herdr-mods' `.gitignore` leaves out.
- Its escape hatch, `ctrl-alt-shift-escape`, renames the shown layout and
  `keys.json` to `*.reset-<time>`. Afterwards, rename them back or copy them
  from this repo and herdr-mods.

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
