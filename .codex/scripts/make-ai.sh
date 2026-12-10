#!/bin/sh
set -eu

usage() {
  printf '%s\n' \
    '使い方: sh .codex/scripts/make-ai.sh ai-<許可済みターゲット>' \
    '        sh .codex/scripts/make-ai.sh help|load-status|base-branch' >&2
  exit 2
}

[ "$#" -eq 1 ] || usage
target=$1

unset MAKEFLAGS MFLAGS GNUMAKEFLAGS MAKEFILES

case "$target" in
  help|load-status|base-branch)
    exec make -s "$target"
    ;;
  ai-actionlint|ai-actions-comment-secret-lint|ai-actions-mise-pin-lint|\
  ai-actions-pin-check|ai-actions-required-check-lint|ai-actions-shellcheck|\
  ai-actions-zizmor|ai-egress-check|ai-images-pin-check|ai-issue-field-lint|\
  ai-scripts-test|ai-scripts-test-cached|ai-shellcheck|ai-suppression-expiry|\
  ai-tools-cooldown-audit|ai-version-stamp-check)
    exec make "$target"
    ;;
  *) usage ;;
esac
