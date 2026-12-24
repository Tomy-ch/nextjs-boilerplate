#!/usr/bin/env sh
# 未送出の閉じた窓を送る。SessionStart で起動する理由は .agents/README.md を参照。
#
# SessionStart のフックは送出を切り離し、常に 0 で戻る。未送出の窓は次の開始で拾う。

set -eu

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
REPO_ROOT=$(CDPATH='' cd -- "${SCRIPT_DIR}/../.." && pwd)
ENTRY="scripts/closed-loop/send"
LAUNCH_FAILURE="${REPO_ROOT}/tmp/closed-loop/send-launch-failure"

run() {
  (cd "${REPO_ROOT}" && pnpm exec tsx "${ENTRY}" "$@")
}

# 明示した設定が無いクローンの既定。
auto_send_by_default() {
  # boilerplate-only:start
  case "$(git -C "${REPO_ROOT}" remote get-url origin 2>/dev/null)" in
    https://github.com/Tomy-ch/nextjs-boilerplate | https://github.com/Tomy-ch/nextjs-boilerplate.git | \
      git@github.com:Tomy-ch/nextjs-boilerplate.git | ssh://git@github.com/Tomy-ch/nextjs-boilerplate.git)
      return 0
      ;;
    *) ;;
  esac
  # boilerplate-only:end
  return 1
}

auto_send_enabled() {
  found=0
  value=$(git -C "${REPO_ROOT}" config --local --type=bool --get closedLoop.autoSend 2>/dev/null) || found=$?
  # 1 は鍵が無いことを表す。読めない値は有効とみなさない。
  case "${found}" in
    0) [ "${value}" = true ] ;;
    1) auto_send_by_default ;;
    *) return 1 ;;
  esac
}

record_launch_failure() {
  (
    umask 077
    mkdir -p "${LAUNCH_FAILURE%/*}" &&
      printf '%s %s\n' "$(date +%s)" "$1" >"${LAUNCH_FAILURE}.$$" &&
      mv -f "${LAUNCH_FAILURE}.$$" "${LAUNCH_FAILURE}"
  ) || :
}

run_background() {
  if ! command -v pnpm >/dev/null 2>&1 || ! command -v gh >/dev/null 2>&1; then
    record_launch_failure dependency
    return
  fi
  result=0
  run --background || result=$?
  case "${result}" in
    0 | 10) ;;
    *) record_launch_failure launch ;;
  esac
}

usage() {
  cat <<'USAGE'
使い方:
  send.sh            閉じたまま未送出の窓を送る（前景。結果を出す）
  send.sh --hook     自動送出が有効なら、切り離して静かに送る（SessionStart）
  send.sh --no-summary
                     モデルによる読解を省き、集計だけを送る
  send.sh --dry-run  何を送るかだけ出す。issue は投稿しない
  send.sh --status   自動送出の設定、未送出候補と直近の失敗をローカルで確認する

送出には pnpm と認証済みの gh が要る。使えない場合は窓を未送出のまま残す。
Claude Code の窓は、選んだ発話の抜粋を手元の Claude CLI に渡して読解する。CLI が使えなければ集計だけを送る。
要確認の窓は次回も GitHub と照合する。過去の投稿が成立しておらず、送信中の処理も無いことを
人が確認できた場合に限り、共有索引の .attempts ディレクトリにある該当窓の印を解除する。
USAGE
}

case "${1:-}" in
  -h | --help)
    usage
    ;;
  --hook)
    if auto_send_enabled; then
      (run_background </dev/null >/dev/null 2>&1 &) || :
    fi
    exit 0
    ;;
  --dry-run | --no-summary)
    run "$1"
    ;;
  --status)
    if auto_send_enabled; then
      printf '%s\n' '自動送出: 有効'
    else
      printf '%s\n' '自動送出: 無効（候補は明示実行でのみ送出）'
    fi
    if command -v pnpm >/dev/null 2>&1; then
      run --status
    else
      printf '%s\n' '未送出: 不明（pnpm がありません）'
      if IFS=' ' read -r epoch stage 2>/dev/null <"${LAUNCH_FAILURE}"; then
        case "${epoch}" in
          '' | *[!0-9]*) exit 0 ;;
          *) : ;;
        esac
        case "${stage}" in
          dependency | launch) printf '直近の起動失敗: %s / epoch %s\n' "${stage}" "${epoch}" ;;
          *) : ;;
        esac
      fi
    fi
    ;;
  '')
    run
    ;;
  *)
    usage >&2
    exit 2
    ;;
esac
