#!/bin/sh
# One round's local checks: tests, the production build (with the size limit), then serve dist/ on port 4190 for a smoke test.
cd "$(dirname "$0")/.." || exit 1
npm test 2>&1 | grep -E "^ℹ (pass|fail)" | tr '\n' ' '
npm run build 2>&1 | grep -E "main JS|error|Error" | head -3
pkill -f "http.server 4190"; (cd dist && python3 -I -m http.server 4190 >/dev/null 2>&1 &); sleep 1; echo "served on http://localhost:4190/vanguard.html"
