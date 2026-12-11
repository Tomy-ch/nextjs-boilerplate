#!/bin/sh
set -eu

usage() {
  printf '%s\n' '使い方: sh .codex/scripts/git-switch-new.sh BRANCH [START_POINT]' >&2
  exit 2
}

case "$#" in
  1|2) ;;
  *) usage ;;
esac

case "$1" in
  feature/*|bugfix/*|hotfix/*) ;;
  *) usage ;;
esac

for argument do
  case "$argument" in
    ''|-*) usage ;;
    *) : ;;
  esac
done

git check-ref-format --branch "$1" >/dev/null || usage

exec git switch -c "$@"
