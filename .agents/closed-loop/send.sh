#!/usr/bin/env sh
# 未送出の閉じた窓を送る。SessionStart で起動する理由は .agents/README.md を参照。
#
# SessionStart のフックは送出を切り離し、常に 0 で戻る。未送出の窓は次の開始で拾う。

set -eu

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
REPO_ROOT=$(CDPATH='' cd -- "${SCRIPT_DIR}/../.." && pwd)
ENTRY="scripts/closed-loop/send"

run() {
  (cd "${REPO_ROOT}" && pnpm exec tsx "${ENTRY}" "$@")
}

usage() {
  cat <<'USAGE'
使い方:
  send.sh            閉じたまま未送出の窓を送る（前景。結果を出す）
  send.sh --hook     同じことを、切り離して静かに行う（SessionStart）
  send.sh --dry-run  何を送るかだけ出す。何も送らない

pnpm と認証済みの gh が要る。無いことは失敗ではない —— 窓は未送出のまま残り、次回が拾う。
USAGE
}

case "${1:-}" in
  -h | --help)
    usage
    ;;
  --hook)
    # 切り離す: SessionStart はネットワークを待ってはならない。失敗が見えないのは意図どおりで、
    # 索引に載らなかった窓を次の開始が拾う。
    command -v pnpm >/dev/null 2>&1 || exit 0
    command -v gh >/dev/null 2>&1 || exit 0
    (run >/dev/null 2>&1 &) || :
    exit 0
    ;;
  --dry-run)
    run --dry-run
    ;;
  '')
    run
    ;;
  *)
    usage >&2
    exit 2
    ;;
esac
