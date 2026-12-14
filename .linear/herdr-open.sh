#!/bin/bash
# Linear "Custom script" -> Herdr.
#
# The Linear desktop app runs this (see ~/.linear/coding-tools.json) when you
# pick "Custom script" from an issue's Build menu. It opens a new Herdr space
# named after the issue, in the folder Linear passes, and starts an agent with
# Linear's prompt as its first message.
#
# Options (put them in "args" in coding-tools.json):
#   --agent CMD   agent to start (default: claude)
#   --no-focus    open the space without switching to it
#   --dry-run     print the request instead of sending it
set -u

HERDR_APP="$HOME/.local/bin/herdr-app"
HERDR_BUNDLE_ID="dev.herdr.app"
JQ=/usr/bin/jq

agent="claude"
focus=true
dry_run=0

# Linear shows stderr when the script fails; the notification covers failures
# that happen after Linear has stopped watching.
fail() {
  echo "herdr-open: $1" >&2
  /usr/bin/osascript -e 'on run argv' \
    -e 'display notification (item 1 of argv) with title "Linear → Herdr"' \
    -e 'end run' "$1" >/dev/null 2>&1
  exit 1
}

while [ $# -gt 0 ]; do
  case "$1" in
    --agent) [ $# -ge 2 ] || fail "--agent needs a command"; agent="$2"; shift 2 ;;
    --no-focus) focus=false; shift ;;
    --dry-run) dry_run=1; shift ;;
    *) fail "unknown argument: $1" ;;
  esac
done

issue="${LINEAR_ISSUE_IDENTIFIER:-}"
prompt="${LINEAR_PROMPT:-}"
folder="${LINEAR_WORK_DIR:-}"

if [ -z "$folder" ]; then
  folder="$HOME"
elif [ ! -d "$folder" ]; then
  fail "folder not found: $folder"
fi

payload="$("$JQ" -n \
  --arg name "${issue:-Linear issue}" \
  --arg folder "$folder" \
  --arg agent "$agent" \
  --arg task "$prompt" \
  --argjson focus "$focus" \
  '{name: $name, folder: $folder, argv: [$agent], focus: $focus}
   + (if $task == "" then {} else {task: $task} end)')" ||
  fail "could not build the Herdr request"

if [ "$dry_run" = 1 ]; then
  printf '%s\n' "$payload"
  exit 0
fi

[ -x "$HERDR_APP" ] || fail "herdr-app not found at $HERDR_APP"

# Start Herdr if its window isn't running, then wait up to 20s for it.
if ! "$HERDR_APP" status >/dev/null 2>&1; then
  /usr/bin/open -b "$HERDR_BUNDLE_ID" || fail "could not start Herdr"
  tries=0
  until "$HERDR_APP" status >/dev/null 2>&1; do
    tries=$((tries + 1))
    [ "$tries" -lt 40 ] || fail "Herdr did not start within 20 seconds"
    sleep 0.5
  done
fi

out="$("$HERDR_APP" do space.new "$payload" 2>&1)" ||
  fail "Herdr could not open the space: $out"

# Bring the Herdr window in front of Linear.
[ "$focus" = true ] && /usr/bin/open -b "$HERDR_BUNDLE_ID"
echo "Opened ${issue:-Linear issue} in Herdr: $folder"
