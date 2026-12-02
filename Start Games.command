#!/bin/bash
# Double-click to play: starts the local game server and opens the menu in your browser.
cd "$(dirname "$0")"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
[ -d node_modules ] || npm install
npm run dev
