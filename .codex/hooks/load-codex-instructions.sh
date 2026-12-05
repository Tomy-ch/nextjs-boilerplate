#!/usr/bin/env sh

set -eu

repository_root=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
cat "${repository_root}/CODEX.md" 2>/dev/null || exit 0
