#!/bin/bash

set -uo pipefail

# Symlink tracked config into $HOME. Everything is linked, never copied, so an
# edit to the repo takes effect immediately and an app writing its config back
# shows up here as a dirty file.
#
# Two levels of linking, because some apps keep live state next to their
# tracked config:
#
#   whole directory  the repo owns every file under it, one symlink is enough
#   single file      the app also stores plugins/locks/logs there, so linking
#                    the directory would hide them
#
# This only links config. Restoring the rest of a machine:
#
#   brew bundle --file Brewfile     packages, including imagemagick which
#                                   snacks.nvim needs to render images
#   herdr-lazy sync                 herdr plugins, from the tracked
#                                   plugins.list at the commits in plugins.lock
#   README, Herdr App               herdr-app's three copied files, the Go
#                                   helpers two of its mods need, and the
#                                   automations scheduler and its service
#
# `herdr-lazy sync` builds plugins from source, and several are Rust. herdr-lazy
# needs edition 2024, so rustup's stable toolchain must be 1.85 or newer — an
# older one fails with "feature `edition2024` is required":
#
#   rustup update stable

# resolve the repo root from this script's own location, so the repo works
# wherever it is cloned rather than only at ~/.dotfiles
dotfiles_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# $HOME/<name> -> repo/<name>. .config is deliberately absent, it is linked
# per entry below so unrelated tools in ~/.config are left alone.
home_entries=(
  .bashrc
  .editorconfig
  .gitconfig
  .profile
  .zshenv
  .zshrc
  # ~/.claude also holds CLAUDE.md, projects/ and daemon state, so only the
  # tracked files are linked
  .claude/settings.json
  .claude/settings.local.json
)

# entries under .config, relative to it. Directories the repo owns outright.
config_dirs=(
  cursor
  ghostty
  nvim
  terminalizer
  vscode
  zed
  # herdr-app mods, vendored from herdr-powertools, munza/herdr-mods,
  # herdr-cria, herdr-usage-status and herdr-automations (see README). The app writes jsconfig.json and gpui-kit.d.ts into each, which
  # .gitignore leaves out; branch-pr and branch-issue also need their Go helper
  # built into bin/ (README, Helpers)
  herdr-app/mods/automations
  herdr-app/mods/back-and-forward
  herdr-app/mods/better-sidebar
  herdr-app/mods/better-tabs
  herdr-app/mods/branch-issue
  herdr-app/mods/branch-pr
  herdr-app/mods/cria-dock-badge
  herdr-app/mods/editor-links
  herdr-app/mods/file-editor
  herdr-app/mods/file-explorer
  herdr-app/mods/git-diff
  herdr-app/mods/git-panel
  herdr-app/mods/go-to-file
  herdr-app/mods/project-search
  herdr-app/mods/quick-actions
  herdr-app/mods/usage-status
  # Herdr's own new-menu, copied (shipped mods are read-only) so its New
  # worktree opens worktrees; better-tabs' + opens it (README, Mods)
  herdr-app/mods/zen-new-menu
  # and Herdr's own menu, for the same reason: a space's menu in better-sidebar
  herdr-app/mods/zen-menu
)

# herdr keeps .plugins.lock, logs and installed plugins in the same directory,
# and every plugin's own config dir lives under herdr/plugins/config
config_files=(
  herdr/config.toml
  # herdr-lazy's declarative plugin set and its lockfile, the record of which
  # plugins to reinstall and at which commits
  herdr/plugins/config/herdr-lazy/plugins.list
  herdr/plugins/config/herdr-lazy/plugins.lock
  # herdr-app rewrites its shipped layouts, mods and AGENTS.md on every start
  # and keeps its state beside them, so only the files that are ours are linked.
  # Not keys.json, settings.json or layouts/herdr-zen.json: the app applies a
  # change when it sees its own folder change, and a write behind a link lands
  # in this repo instead, so a change took 5-10 s rather than 0.1 s. Those
  # three are copies; the README has the commands to record and seed them.
  herdr-app/AGENTS.local.md
)

# .gitignore and .versions belong to the repo itself and are deliberately not
# linked into $HOME.

dry_run=false
only=""
backup_dir="$HOME/.dotfiles_backup/$(date +"%Y%m%d%H%M%S")"
linked=0
skipped=0
backed_up=0

usage() {
  echo "Usage: $(basename "$0") [--dry-run] [--only <name>]"
  echo
  echo "  --dry-run      show what would change without touching anything"
  echo "  --only <name>  link only the entries under ~/.config/<name> (herdr-app,"
  echo "                 nvim, ghostty...) and nothing in \$HOME itself"
}

# the first folder of every .config entry, the names --only accepts
config_names() {
  local name
  for name in "${config_dirs[@]}" "${config_files[@]}"; do
    echo "${name%%/*}"
  done | sort -u
}

parse_args() {
  while [ $# -gt 0 ]; do
    case "$1" in
      --dry-run) dry_run=true ;;
      --only)
        if [ $# -lt 2 ] || [ -z "$2" ]; then
          echo "--only needs a name" >&2
          usage >&2
          exit 1
        fi
        only="$2"
        shift
        ;;
      --only=*) only="${1#--only=}" ;;
      -h | --help)
        usage
        exit 0
        ;;
      *)
        echo "Unknown option: $1" >&2
        usage >&2
        exit 1
        ;;
    esac
    shift
  done

  if [ -n "$only" ] && ! config_names | grep -qxF -- "$only"; then
    echo "Nothing to link for --only $only. Names: $(config_names | tr '\n' ' ')" >&2
    exit 1
  fi
}

# move whatever currently occupies $1 into the backup directory, keeping its
# path so two files with the same basename cannot collide
back_up() {
  local dest="$1"
  local rel="${dest#"$HOME"/}"
  local target="$backup_dir/$rel"

  if $dry_run; then
    echo "  would back up: $rel"
    backed_up=$((backed_up + 1))
    return
  fi

  mkdir -p "$(dirname "$target")"
  mv "$dest" "$target"
  echo "  backed up: $rel"
  backed_up=$((backed_up + 1))
}

# link $1 (inside the repo) to $2 (inside $HOME)
link_one() {
  local src="$1"
  local dest="$2"
  local rel="${dest#"$HOME"/}"

  if [ ! -e "$src" ]; then
    echo "  missing in repo, skipped: ${src#"$dotfiles_dir"/}" >&2
    skipped=$((skipped + 1))
    return
  fi

  # already pointing where we want it
  if [ -L "$dest" ] && [ "$(readlink "$dest")" = "$src" ]; then
    skipped=$((skipped + 1))
    return
  fi

  # -e is false for a broken symlink, so test -L as well
  if [ -e "$dest" ] || [ -L "$dest" ]; then
    back_up "$dest"
  fi

  if $dry_run; then
    echo "  would link: $rel"
    linked=$((linked + 1))
    return
  fi

  mkdir -p "$(dirname "$dest")"
  ln -s "$src" "$dest"
  echo "  linked: $rel"
  linked=$((linked + 1))
}

link_home_entries() {
  local name
  for name in "${home_entries[@]}"; do
    link_one "$dotfiles_dir/$name" "$HOME/$name"
  done
}

link_config_entries() {
  local name
  for name in "${config_dirs[@]}" "${config_files[@]}"; do
    # --only keeps the entries under that one .config folder
    if [ -n "$only" ] && [ "${name%%/*}" != "$only" ]; then
      continue
    fi
    link_one "$dotfiles_dir/.config/$name" "$HOME/.config/$name"
  done
}

main() {
  parse_args "$@"

  echo "Installing dotfiles from $dotfiles_dir"
  [ -n "$only" ] && echo "(only ~/.config/$only)"
  $dry_run && echo "(dry run, nothing will be changed)"
  echo

  # .config is linked per entry rather than wholesale, so unrelated tools in
  # ~/.config (gh, mise, starship) are left alone
  link_config_entries
  [ -z "$only" ] && link_home_entries

  echo
  echo "linked: $linked   already correct: $skipped   backed up: $backed_up"
  if [ "$backed_up" -gt 0 ] && ! $dry_run; then
    echo "backups in: $backup_dir"
  fi

  echo
  case "$only" in
    "")
      echo "config only. next: brew bundle --file Brewfile, then herdr-lazy sync"
      echo "(herdr-lazy sync builds Rust plugins, needs rustup stable >= 1.85)"
      ;;
    herdr-app)
      echo "herdr-app's links only. next: README, Herdr App, Set up on a new machine"
      echo "(herdr-mods, the three copied files, the Go helpers, the scheduler)"
      ;;
    *) echo "~/.config/$only only." ;;
  esac
}

main "$@"
