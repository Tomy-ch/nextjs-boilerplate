#!/usr/bin/env sh
# 未送出の閉じた窓を送る。SessionStart で起動する理由は .agents/README.md を参照。
#
# SessionStart のフックは送出を切り離し、常に 0 で戻る。未送出の窓は次の開始で拾う。

set -eu

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
REPO_ROOT=$(CDPATH='' cd -- "${SCRIPT_DIR}/../.." && pwd)
ENTRY="scripts/closed-loop/send"
LOCK_DIR="${REPO_ROOT}/tmp/closed-loop/send.lock"

# 同じ窓を二重に送らないよう、送出をディレクトリの作成で排他する。
# 残留ロックは後続の送出を止めるため、期限を過ぎたロックを回収する。
LOCK_STALE_SEC=1800

# `stat` の旗は BSD と GNU で違うので `find -mmin` を使う。
lock_is_stale() {
  [ -d "${LOCK_DIR}" ] || return 1
  [ -n "$(find "${LOCK_DIR}" -maxdepth 0 -mmin "+$((LOCK_STALE_SEC / 60))" 2>/dev/null)" ]
}

acquire_lock() {
  mkdir -p "$(dirname -- "${LOCK_DIR}")" 2>/dev/null || return 1
  mkdir "${LOCK_DIR}" 2>/dev/null && return 0
  lock_is_stale || return 1
  rmdir "${LOCK_DIR}" 2>/dev/null || return 1
  mkdir "${LOCK_DIR}" 2>/dev/null
}

release_lock() {
  rmdir "${LOCK_DIR}" 2>/dev/null || :
}

run() {
  (cd "${REPO_ROOT}" && pnpm exec tsx "${ENTRY}" "$@")
}

# ロックを掛けるのは実際に送る経路だけ。`--dry-run` は索引を触らないので、送出が走っている
# 最中でも見られてよい。
locked_run() {
  acquire_lock || return 0
  trap 'release_lock' INT TERM
  # `set -e` の下では run が落ちると以降が走らないため、`if` で終了コードを受けてから解放する。
  # 失敗しても握ったままにしないのが、ここの要件である。
  if run; then status=0; else status=$?; fi
  release_lock
  return "${status}"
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
    (locked_run >/dev/null 2>&1 &) || :
    exit 0
    ;;
  --dry-run)
    run --dry-run
    ;;
  '')
    locked_run
    ;;
  *)
    usage >&2
    exit 2
    ;;
esac
