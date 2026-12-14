#!/bin/bash
# Linear "Custom script" -> Herdr: Build opens the issue in its own worktree.
#
# The Linear desktop app runs this (see ~/.linear/coding-tools.json) when you
# pick Work on issue → Custom script, the issue's Build menu. The issue's
# worktree is the one whose branch holds the issue ID (Linear's branch, or one
# named by hand around the ID):
#   - it has a Herdr space: that space is shown;
#   - it has none: a space opens there, with the agent on Linear's prompt;
#   - there is none: it is made first, in a folder named after a random sea
#     creature as Herdtrees names them, on Linear's branch, and its space gets
#     a setup tab that installs the dependencies.
# Herdr names a space after its folder, so the worktree's name is the space's.
#
# Options (put them in "args" in coding-tools.json):
#   --agent CMD   agent to start (default: claude)
#   --here        open the issue in the folder Linear passes, as it is, as
#                 this script did before it made worktrees
#   --no-focus    open the space without switching to it
#   --dry-run     print what it would do, and change nothing
#
# It never changes the main checkout's files or branch, and never deletes or
# forces anything: when git refuses, it stops and says why. Each run is logged
# in ~/Library/Logs/herdr-open.log.
set -u

HERDR_APP=${HERDR_APP:-$HOME/.local/bin/herdr-app}
HC=${HC:-$HOME/.local/bin/hc}
[ -x "$HERDR_APP" ] || HERDR_APP=$(command -v herdr-app 2>/dev/null || true)
[ -x "$HC" ] || HC=$(command -v hc 2>/dev/null || true)
# Empty, the window is left where it is (the tests set it so).
HERDR_BUNDLE_ID=${HERDR_BUNDLE_ID-dev.herdr.app}
JQ=/usr/bin/jq
SETTINGS=${HERDR_APP_HOME:-$HOME/.config/herdr-app}/settings.json
LOG=$HOME/Library/Logs/herdr-open.log
# git, and the repo's hooks with it, get the system PATH only, as from Linear:
# a post-checkout hook's own background install then fails at once instead of
# racing the setup tab's.
SYSPATH=/usr/bin:/bin:/usr/sbin:/sbin
# Herdtrees' sea creatures (herdr-mods: herdtrees/mods/herdtrees/dialog.js).
NAMES="anchovy angelfish barracuda blenny bluegill bonito carp catfish cod cuttlefish
damselfish dory eel flounder goby grouper guppy haddock hake halibut herring jellyfish
killifish krill lamprey limpet lionfish lobster mackerel manta marlin minnow mullet nautilus
nerite octopus oyster perch pike plaice pollock pufferfish remora salmon sardine scallop
seahorse shrimp skate snapper sole squid starfish stingray sturgeon sunfish tarpon tetra
trout tuna turbot urchin wahoo whelk wrasse"
TAB=$'\t' US=$'\037'

agent="claude"
focus=true
here=0
dry_run=0
issue="" top="" main=""

tilde() { case "$1" in "$HOME" | "$HOME"/*) printf '~%s' "${1#"$HOME"}" ;; *) printf '%s' "$1" ;; esac; }

log() {
  [ "$dry_run" = 1 ] && return 0
  mkdir -p "${LOG%/*}" 2>/dev/null
  printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >>"$LOG" 2>/dev/null
  return 0
}

# Linear shows stderr when the script fails in its first seconds; the
# notification covers failures after it has stopped watching.
fail() {
  echo "herdr-open: $1" >&2
  log "${issue:-?}: $1"
  [ "$dry_run" = 1 ] || /usr/bin/osascript -e 'on run argv' \
    -e 'display notification (item 1 of argv) with title "Linear → Herdr"' \
    -e 'end run' "$1" >/dev/null 2>&1
  exit 1
}

git_() { PATH=$SYSPATH GIT_TERMINAL_PROMPT=0 /usr/bin/git "$@"; }

while [ $# -gt 0 ]; do
  case "$1" in
    --agent) [ $# -ge 2 ] || fail "--agent needs a command"; agent="$2"; shift 2 ;;
    --here) here=1; shift ;;
    --no-focus) focus=false; shift ;;
    --dry-run) dry_run=1; shift ;;
    *) fail "unknown argument: $1" ;;
  esac
done

issue=${LINEAR_ISSUE_IDENTIFIER:-}
branch=${LINEAR_ISSUE_BRANCH_NAME:-}
prompt=${LINEAR_PROMPT:-}
folder=${LINEAR_WORK_DIR:-}

[ -n "$folder" ] || fail "Linear passed no folder: choose the repository's folder in Linear"
[ -d "$folder" ] || fail "folder not found: $folder"
folder=$(cd "$folder" && pwd) || fail "can't open $folder"
[ -n "$HERDR_APP" ] && [ -x "$HERDR_APP" ] || fail "herdr-app not found in ~/.local/bin or on the PATH"
[ -x "$JQ" ] || fail "jq not found at $JQ"

# Herdr's window, started when it isn't open (up to 20 s); a dry run only looks.
if ! "$HERDR_APP" status >/dev/null 2>&1; then
  if [ "$dry_run" = 1 ]; then
    echo "Herdr isn't open: it would be started"
  else
    [ -n "$HERDR_BUNDLE_ID" ] && /usr/bin/open -b "$HERDR_BUNDLE_ID" || fail "could not start Herdr"
    tries=0
    until "$HERDR_APP" status >/dev/null 2>&1; do
      tries=$((tries + 1))
      [ "$tries" -lt 40 ] || fail "Herdr did not start within 20 seconds"
      sleep 0.5
    done
  fi
fi

front() {
  [ "$focus" = true ] && [ -n "$HERDR_BUNDLE_ID" ] && /usr/bin/open -b "$HERDR_BUNDLE_ID"
  return 0
}

# The local space that shows a folder, as "id<TAB>name": its folder is that
# folder or inside it, or one of its terminals works there. The space named
# after the folder comes first, then one whose folder is exactly it.
space_for() {
  local path=$1 real spaces terms
  real=$(cd "$path" 2>/dev/null && pwd -P) || real=$path
  spaces=$("$HERDR_APP" ls 2>/dev/null) || return 0
  terms=""
  [ -z "$HC" ] || terms=$("$HC" ls --json 2>/dev/null) || terms=""
  [ -n "$terms" ] || terms='{"terminals": []}'
  printf '%s\n%s\n' "$spaces" "$terms" | "$JQ" -nr --arg p "$path" --arg r "$real" --arg b "${path##*/}" '
    def at($x): $x == $p or $x == $r or ($x | startswith($p + "/")) or ($x | startswith($r + "/"));
    input as $s | input as $t
    | ([$t.terminals[]? | select(.address != null) | {key: .address, value: (.cwd // "")}]
       | from_entries) as $cwd
    | [$s.spaces[]? | select((.machine // "") == "")
       | {id, name, folder: (.folder // ""),
          cwds: [.tabs[]?.terminals[]? | (.terminal // empty) | $cwd[.] // empty]}
       | select(at(.folder) or any(.cwds[]; at(.)))]
    | sort_by(if .name == $b then 0 elif (.folder == $p or .folder == $r) then 1 else 2 end)
    | first // empty
    | "\(.id)\t\(.name)"'
}

# Shows a space space_for found.
show() {
  local id=${1%%"$TAB"*} name=${1#*"$TAB"} out
  if [ "$dry_run" = 1 ]; then
    echo "would show its space, $name"
    return 0
  fi
  if [ "$focus" = true ]; then
    out=$("$HERDR_APP" do space.select "$("$JQ" -nc --arg id "$id" '{id: $id}')" 2>&1) ||
      fail "Herdr could not show the space $name: $out"
  fi
  front
  log "${issue:-?}: showed $name"
  echo "Showed ${issue:-the issue}'s space in Herdr: $name"
}

# Opens a space on a folder, the agent on Linear's prompt, and beside it a
# setup tab when the folder's pnpm dependencies aren't installed: always in a
# worktree just made (pass 1), else when it has no node_modules.
open_space() {
  local path=$1 fresh=${2:-0} look=$1 payload out sid install="" tab
  [ "$fresh" = 1 ] && [ "$dry_run" = 1 ] && look=$top
  if [ -f "$look/pnpm-lock.yaml" ] && { [ "$fresh" = 1 ] || [ ! -d "$path/node_modules" ]; }; then
    install="pnpm install"
    # The tendiz-app hook links the main checkout's skills into a new worktree
    # and skips restoring them in its own install; so does this one.
    if [ -L "$path/.agents/skills" ] || { [ "$fresh" = 1 ] && [ -d "$main/.agents/skills" ]; }; then
      install="SKIP_SKILLS_POSTINSTALL=1 $install"
    fi
    install="$install; exec zsh -i"
  fi
  payload=$("$JQ" -nc --arg folder "$path" --arg agent "$agent" --arg task "$prompt" --argjson focus "$focus" \
    '{folder: $folder, argv: [$agent], focus: $focus} + (if $task == "" then {} else {task: $task} end)')
  if [ "$dry_run" = 1 ]; then
    echo "would open a space there: herdr-app do space.new $(printf '%s' "$payload" |
      "$JQ" -c 'if (.task // "" | length) > 40 then .task = .task[0:40] + "…" else . end')"
    [ -z "$install" ] || echo "and a setup tab in it: zsh -ic '$install'"
    return 0
  fi
  out=$("$HERDR_APP" do space.new "$payload" 2>&1) || fail "Herdr could not open the space: $out"
  sid=$(printf '%s' "$out" | "$JQ" -r '.space // empty' 2>/dev/null)
  if [ -n "$install" ] && [ -n "$sid" ]; then
    tab=$("$JQ" -nc --arg space "$sid" --arg folder "$path" --arg cmd "$install" \
      '{name: "setup", space: $space, folder: $folder, argv: ["/bin/zsh", "-ic", $cmd], focus: false}')
    out=$("$HERDR_APP" do tab.new "$tab" 2>&1) || fail "Herdr opened the space but not its setup tab: $out"
  fi
  front
}

# --here: the folder Linear passed, as it is.
if [ "$here" = 1 ]; then
  found=$(space_for "$folder")
  if [ -n "$found" ]; then
    show "$found"
  else
    open_space "$folder"
    [ "$dry_run" = 1 ] || {
      log "${issue:-?}: opened a space in $(tilde "$folder")"
      echo "Opened ${issue:-the issue} in Herdr: $(tilde "$folder")"
    }
  fi
  exit 0
fi

[ -n "$issue" ] || fail "Linear passed no issue ID"
printf '%s\n' "$issue" | /usr/bin/grep -Eq '^[A-Za-z][A-Za-z0-9]*-[0-9]+$' || fail "unexpected issue ID: $issue"
id=$(printf '%s' "$issue" | tr '[:upper:]' '[:lower:]')

top=$(git_ -C "$folder" rev-parse --show-toplevel 2>/dev/null) || fail "not in a git repository: $(tilde "$folder")"
common=$(git_ -C "$folder" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) ||
  fail "git can't read $(tilde "$folder")"
main=${common%/.git}
repo=${main##*/}
if [ "$repo" = .bare ]; then repo=${main%/.bare}; repo=${repo##*/}; fi

# One Build at a time, so two clicks can't both make the issue's worktree. A
# lock whose run has ended is taken over.
lock=${TMPDIR:-/tmp}/herdr-open.lock
if [ "$dry_run" != 1 ]; then
  tries=0
  until mkdir "$lock" 2>/dev/null; do
    holder=$(cat "$lock/pid" 2>/dev/null)
    if { [ -n "$holder" ] && ! kill -0 "$holder" 2>/dev/null; } ||
      { [ -z "$holder" ] && [ -n "$(/usr/bin/find "$lock" -maxdepth 0 -mmin +1 2>/dev/null)" ]; }; then
      rm -f "$lock/pid"
      rmdir "$lock" 2>/dev/null
      continue
    fi
    tries=$((tries + 1))
    [ "$tries" -lt 240 ] || fail "another Build has been running for two minutes"
    sleep 0.5
  done
  echo $$ >"$lock/pid"
  trap 'rm -f "$lock/pid"; rmdir "$lock" 2>/dev/null' EXIT
fi

# The repo's worktrees: path, branch, and ok, gone (its folder is) or bare.
list=$(git_ -C "$main" worktree list --porcelain 2>&1) || fail "git can't list $repo's worktrees: $list"
rows=$(printf '%s\n' "$list" | /usr/bin/awk -v OFS="$US" '
  function out() { if (p != "") print p, b, (bare ? "bare" : (gone ? "gone" : "ok")) }
  /^worktree / { out(); p = substr($0, 10); b = ""; gone = 0; bare = 0; next }
  /^branch refs\/heads\// { b = substr($0, 19); next }
  /^bare$/ { bare = 1; next }
  /^prunable/ { gone = 1; next }
  END { out() }')

# The issue's worktree: Linear's branch exactly, else the first whose branch
# holds the ID as a word (pro-1234 in you/pro-1234-fix, not in pro-12345).
first="" wt="" exact="" held="" taken=" "
while IFS=$US read -r p b s; do
  [ -n "$p" ] || continue
  [ -n "$first" ] || first=$p
  taken="$taken${p##*/} "
  if [ "$s" != ok ] || [ ! -d "$p" ]; then
    [ -n "$branch" ] && [ "$b" = "$branch" ] && held=$p
    continue
  fi
  [ -n "$b" ] || continue
  if [ -n "$branch" ] && [ "$b" = "$branch" ]; then
    exact=$p
  elif [ -z "$wt" ] && printf '%s\n' "$b" | tr '[:upper:]' '[:lower:]' |
    /usr/bin/grep -Eq "(^|[^a-z0-9])$id([^0-9]|\$)"; then
    wt=$p
  fi
done <<EOF
$rows
EOF
[ -z "$exact" ] || wt=$exact

if [ -n "$wt" ]; then
  found=$(space_for "$wt")
  if [ -n "$found" ]; then
    show "$found"
    exit 0
  fi
  [ "$wt" != "$first" ] ||
    fail "$issue's branch is checked out in $repo's main checkout, $(tilde "$wt"): Build won't start an agent there"
  case "$wt" in
    */.claude/worktrees/*)
      fail "$issue's branch is open in a Claude temporary worktree, $(tilde "$wt"): finish or remove it there, then Build again" ;;
  esac
  echo "$issue's worktree: $(tilde "$wt")"
  open_space "$wt"
  [ "$dry_run" = 1 ] || {
    log "$issue: opened a space in $(tilde "$wt")"
    echo "Opened $issue in Herdr: $(tilde "$wt")"
  }
  exit 0
fi

[ -z "$held" ] ||
  fail "$branch belongs to a worktree whose folder is gone, $(tilde "$held"): git worktree prune in $(tilde "$main") frees it"
[ -n "$branch" ] ||
  fail "Linear passed no branch name: add LINEAR_ISSUE_BRANCH_NAME to env in ~/.linear/coding-tools.json"
git_ -C "$main" check-ref-format --branch "$branch" >/dev/null 2>&1 || fail "\"$branch\" isn't a valid branch name"

# Where Herdr's worktrees go: its worktrees.directory, as Herdtrees reads it.
dir=$("$JQ" -r '.worktrees.directory // empty' "$SETTINGS" 2>/dev/null)
[ -n "$dir" ] || dir='~/.herdr/worktrees'
case $dir in
  '~') dir=$HOME ;;
  '~/'*) dir=$HOME/${dir#'~/'} ;;
  /*) ;;
  *) fail "worktrees.directory must be an absolute path or start with ~/ (in $(tilde "$SETTINGS"))" ;;
esac
dir=${dir%/}/$repo

# A sea creature no worktree of the repo uses (gone ones too) and no folder
# holds, else anchovy-2, anchovy-3…
pick() {
  local n k=2
  set --
  for n in $NAMES; do
    case $taken in *" $n "*) continue ;; esac
    [ -e "$dir/$n" ] || set -- "$@" "$n"
  done
  if [ $# -gt 0 ]; then
    shift $((RANDOM % $#))
    printf '%s' "$1"
    return 0
  fi
  while [ -e "$dir/anchovy-$k" ] || case $taken in *" anchovy-$k "*) true ;; *) false ;; esac; do
    k=$((k + 1))
  done
  printf 'anchovy-%s' "$k"
}
name=$(pick)
path=$dir/$name

# Linear's branch: the local one, else origin's, else new from the remote's
# default branch, fetched first (without a prompt, and given up after 90 s).
remote() {
  PATH=$SYSPATH GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND='ssh -o BatchMode=yes -o ConnectTimeout=15' \
    /usr/bin/perl -e "alarm $1; exec @ARGV" /usr/bin/git -C "$main" "${@:2}" >/dev/null 2>&1
}
has_origin=0 on_origin=0 fetched=""
git_ -C "$main" remote get-url origin >/dev/null 2>&1 && has_origin=1
if [ "$has_origin" = 1 ]; then
  if [ "$dry_run" = 1 ]; then
    echo "would fetch origin"
  elif ! remote 90 fetch --quiet origin; then
    fetched=" (origin couldn't be fetched: from what this Mac had)"
  fi
fi
if git_ -C "$main" show-ref --verify --quiet "refs/remotes/origin/$branch"; then
  on_origin=1
elif [ "$dry_run" = 1 ] && [ "$has_origin" = 1 ] && remote 30 ls-remote --exit-code --heads origin "refs/heads/$branch"; then
  on_origin=1 # a dry run doesn't fetch, so it asks origin
fi
if git_ -C "$main" show-ref --verify --quiet "refs/heads/$branch"; then
  set -- worktree add "$path" "$branch"
  how="its branch $branch"
elif [ "$on_origin" = 1 ]; then
  set -- worktree add --track -b "$branch" "$path" "origin/$branch"
  how="$branch from origin"
else
  base=""
  for b in "$(git_ -C "$main" symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null)" \
    origin/main origin/master main master; do
    if [ -n "$b" ] && git_ -C "$main" rev-parse --verify --quiet "$b^{commit}" >/dev/null 2>&1; then
      base=$b
      break
    fi
  done
  [ -n "$base" ] || fail "found no main branch in $repo to start $branch from"
  set -- worktree add --no-track -b "$branch" "$path" "$base"
  how="a new branch $branch from $base"
fi

drawn=""
[ "$dry_run" != 1 ] || drawn=" (a name drawn again on each run)"
echo "$issue in $repo: a new worktree, $(tilde "$path")$drawn, on $how$fetched"
if [ "$dry_run" = 1 ]; then
  echo "would run: git -C $(tilde "$main") $*"
else
  out=$(git_ -C "$main" "$@" 2>&1) ||
    fail "git couldn't make the worktree: $(printf '%s\n' "$out" | /usr/bin/grep -v '^Preparing' | tail -1)"
  log "$issue: made $(tilde "$path") on $how"
fi
open_space "$path" 1
[ "$dry_run" = 1 ] || {
  log "$issue: opened a space in $(tilde "$path")"
  echo "Opened $issue in Herdr: $(tilde "$path")"
}
