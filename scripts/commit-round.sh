#!/bin/sh
# usage: scripts/commit-round.sh N msg.txt - commits round N's Vanguard changes with the message in msg.txt and pushes (a push to main deploys)
set -e
cd "$(dirname "$0")/.."
[ -f "$2" ] || { echo "message file missing: $2"; exit 1; }
printf '\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n' >> "$2"
git add -A src/vanguard vanguard.html tests
git commit -q -F "$2"
git push -q origin main
git log --oneline -1 | cut -c1-70
