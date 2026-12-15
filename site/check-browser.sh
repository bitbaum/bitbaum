#!/usr/bin/env bash
# The real-browser checks of a built site/dist, from one list.
#   bash site/check-browser.sh          # all seven: the pull-request check
#   bash site/check-browser.sh --data   # those whose result can change with the data: the publish
#
# The pull request checks the code with all seven. A publish ships that same
# code with fresher fleet data, so it repeats only the checks the data can
# break (a long project name, a new package card); the other four (theme,
# hire, cast, figures) test code the pull request already proved, and on a
# timer no code has changed at all. That took 7-9 of a publish's 11 minutes.
# One after another, on purpose: they are CPU-bound, and side by side on a
# 4-core runner the timing-sensitive ones failed (2026-12-15: figures timed
# out, the hire cursor check missed) — a flaky publish wastes a whole rerun.
set -uo pipefail
cd "$(dirname "$0")/.."
all=(theme hire studio responsive packages cast figures)
data=(studio responsive packages)
if [ "${1:-}" = "--data" ]; then checks=("${data[@]}"); else checks=("${all[@]}"); fi
port="${PORT:-8731}"
base="http://127.0.0.1:$port"
python3 -m http.server "$port" --directory site/dist >/dev/null 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null' EXIT
for _ in $(seq 1 50); do curl -fs -o /dev/null "$base/" && break; sleep 0.1; done

failed=()
for c in "${checks[@]}"; do
  start=$SECONDS
  echo "::group::check-$c"
  node "site/check-$c.mjs" "$base" || failed+=("$c")
  echo "::endgroup::"
  echo "check-$c: $((SECONDS - start)) s"
done
if ((${#failed[@]})); then echo "FAILED: ${failed[*]}"; exit 1; fi
echo "all ${#checks[@]} browser checks passed"
