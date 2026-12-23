#!/usr/bin/env sh
# 作業の窓の段の境界を打刻し、各段が実際にどれだけ掛かったかを後から言えるようにする。
#
# 段の境界は、それを越えたワークフロー以外のどこにも存在しない。だから越えた側がここで刻む。
#
# 単位はセッションではなく**窓**なので、打刻は checkout ごとではなく窓ごとに綴じる。何が窓を開き
# 何が閉じるかは下の ROTATING_SOURCES が持つ。なぜ打刻なのか、なぜ窓なのかは [README](../README.md)。
#
# 打刻はすべて**イベントの列**である。1 つの名前に 1 ファイル、1 行 1 epoch、常に追記
# （読む側がどう取るかは [README](../README.md)）。この形を選んだ理由は 2 つ。
#
#   ファイルを分ける    打刻は複数のプロセスから追記される。git の hook はセッションの途中で
#                       発火し、2 つのセッションが 1 つの checkout を共有することもある。
#                       1 つのファイルへ追記すると書き込みが交錯する。分ければ衝突しない。
#                       守られるのは**打刻だけ**で、現在の窓を指すポインタは共有の 1 ファイルなので
#                       下のロックが要る。
#   1 行 1 epoch        解析せずに比較でき、どの言語からも読め、取り違える timezone が無い。
#
# 打刻は checkout の追跡外 `tmp/` に住む（[README](../README.md)）。
#
# **名前の集合は閉じている。**知らない名前は、黙ってファイルを作らずに拒む。防いでいる失敗は
# 「打ち間違いが、誰も読まない打刻になる」こと —— なぜその段にデータが無いのかと誰かが問うまで
# 見えない。
#
# フック側の呼び出しは打刻の失敗を吸収する。開閉の条件は .agents/README.md を参照。

set -eu

SCRIPT_DIR=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
REPO_ROOT=$(CDPATH='' cd -- "${SCRIPT_DIR}/../.." && pwd)
LOOP_DIR="${REPO_ROOT}/tmp/closed-loop"
CURRENT_FILE="${LOOP_DIR}/current"
session_id=""
session_client=""
transcript_path=""

# ループが報告する段。ここへ足すことが、書けるようにすることである。
KNOWN_MARKS='openedAt planApprovedAt implStartedAt commitAt reviewStartedAt prOpenedAt mergedAt closedAt'

# 窓を終わらせるのは、人が「それは終わった」と言うこと —— 文脈の明示的な破棄、あるいは人が
# 自分で打った圧縮。`startup` と `resume` は既に開いているものを続ける。**`compact` をここへ足さない**
# —— SessionStart は自動の圧縮と手動の圧縮を区別せずに報告し、境界なのは手動のほうだけである。
# だから手動側は、`trigger` を持つ PreCompact で捕まえる。

# 現在の窓を指すポインタは、その窓に打刻するすべての処理で共有する。
# ローテーションは複数のコマンドに跨る read-modify-write で、2 つのプロセスが同時に行うと窓が
# 1 つ孤児になる。
#
# ロックに `mkdir` を使うのは、どの POSIX ファイルシステムでも原子的で、macOS が持たない `flock` を
# 要らないため。停止したプロセスが残したロックは以後の実行をすべて詰まらせるので、待ちは有限にして
# 諦める —— ローテーションを 1 回落とすとデータが劣化するだけだが、hook が固まると作業が止まる。
LOCK_DIR="${LOOP_DIR}/.rotate.lock"
LOCK_HELD=0
LOCK_ATTEMPTS=50

acquire_lock() {
  attempt=0
  while [ "${attempt}" -lt "${LOCK_ATTEMPTS}" ]; do
    if mkdir "${LOCK_DIR}" 2>/dev/null; then
      LOCK_HELD=1
      return 0
    fi
    attempt=$((attempt + 1))
    sleep 0.1
  done
  return 1
}

release_lock() {
  [ "${LOCK_HELD}" -eq 1 ] || return 0
  rmdir "${LOCK_DIR}" 2>/dev/null || :
  LOCK_HELD=0
}

trap release_lock EXIT
trap 'exit 0' INT TERM

usage() {
  cat <<'USAGE'
使い方:
  marks.sh <name>     現在の窓に <name> を打刻する
  marks.sh --list     現在の窓の打刻を `<name> <epoch>` の行で出す
  marks.sh --window   現在の窓の id を出す（無ければ開く）
  marks.sh --names    書ける打刻の名前を出す
  marks.sh --hook <event>
                      hook から呼ばれる。<event> は次のいずれか:
                        session-start  `source` が窓を終わらせるものなら回す。でなければ続ける
                        pre-compact    `trigger` が手動なら回す。でなければ続ける
                        session-end    現在の窓を閉じる

打刻は、この checkout の tmp/closed-loop/marks/<window-id>/ に書かれる。
USAGE
}

is_known() {
  for known in ${KNOWN_MARKS}; do
    [ "$1" = "${known}" ] && return 0
  done
  return 1
}

# 同じ秒に開いた 2 つの窓が衝突しない程度の乱雑さ。uuid のバイナリが入っていることに依存しない。
new_window_id() {
  suffix=$(od -An -N4 -tx1 /dev/urandom 2>/dev/null | tr -d ' \n') || suffix=""
  [ -n "${suffix}" ] || suffix=$$
  printf 'w%s-%s' "$(date +%s)" "${suffix}"
}

open_window() {
  mkdir -p "${LOOP_DIR}"
  acquire_lock || {
    # ロックを取れなければ、既に別プロセスがローテーションしている。そちらの結果に従うのが
    # 正しく、ここで重ねて開くと窓が二重になる。
    current_window_unsafe
    return 0
  }
  if [ "${1:-}" = "ensure" ] &&
    active=$(current_window_unsafe) && ! is_window_closed "${active}"; then
    opened_id=${active}
  else
    opened_id=$(open_window_locked)
  fi
  release_lock
  printf '%s' "${opened_id}"
}

open_window_locked() {
  close_window
  id=$(new_window_id)
  mkdir -p "${LOOP_DIR}/marks/${id}"
  record_session_source "${id}"
  date +%s >>"${LOOP_DIR}/marks/${id}/openedAt"
  # ポインタは最後に、一時ファイル経由で差し替える。窓の中身が揃う前にポインタだけが
  # 新窓を指す瞬間を作らないため。同一ディレクトリ内の mv は原子的に置き換わる。
  printf '%s\n' "${id}" >"${CURRENT_FILE}.tmp.$$"
  mv "${CURRENT_FILE}.tmp.$$" "${CURRENT_FILE}"
  printf '%s' "${id}"
}

# 出ていく窓に打刻することが、窓を閉区間にする。これが無いと、どの窓も最後の段が無限へ伸び、
# その段の所要時間を計算できない。
close_window() {
  id=$(current_window_unsafe) || return 0
  dir="${LOOP_DIR}/marks/${id}"
  [ -d "${dir}" ] || return 0
  [ -f "${dir}/closedAt" ] || date +%s >>"${dir}/closedAt"
}

# 現在の窓を読むだけで、無ければ開かない。診断や一覧のように「見るだけ」の経路が窓を作ってしまうと、
# 誰も打刻しない空の窓がレポートに残り続ける。
current_window_unsafe() {
  [ -f "${CURRENT_FILE}" ] || return 1
  id=$(cat "${CURRENT_FILE}")
  [ -n "${id}" ] || return 1
  printf '%s' "${id}"
}

current_window() {
  current_window_unsafe && return 0
  open_window ensure
}

# 窓 ID を引数で受け取る。呼び出し側が 1 度だけ読んだ ID に対して判定と書き込みの両方を行える
# ようにするため。読み直すと、その間にローテーションが割り込んだとき、判定した窓と書き込む窓が
# 食い違う。
is_window_closed() {
  [ -n "${1:-}" ] || return 1
  [ -f "${LOOP_DIR}/marks/$1/closedAt" ]
}

select_session() {
  case "$1" in
    ''|*[!a-zA-Z0-9_-]*) return 1 ;;
    *) session_id=$1 ;;
  esac
  session_client=$2
  CURRENT_FILE="${LOOP_DIR}/current.${session_client}.${session_id}"
  LOCK_DIR="${LOOP_DIR}/.rotate.${session_client}.${session_id}.lock"
}

record_session_source() {
  [ -n "${session_id}" ] || return 0
  source_file="${LOOP_DIR}/marks/$1/${session_client}"
  [ -n "${transcript_path}" ] || [ ! -f "${source_file}" ] || return 0
  printf '%s\n%s\n' "${session_id}" "${transcript_path}" >"${source_file}.tmp.$$"
  mv "${source_file}.tmp.$$" "${source_file}"
}

read_session_hook() {
  hook_name=$1
  # シェルへ渡すのは改行を含まない 3 項目だけ。
  node -e '
    const fs = require("node:fs");
    const [event] = process.argv.slice(1);
    const names = {
      "session-start": "SessionStart",
      "pre-compact": "PreCompact",
      "session-end": "SessionEnd",
    };
    try {
      const data = JSON.parse(fs.readFileSync(0, "utf8"));
      if (data?.hook_event_name !== names[event] || typeof data.session_id !== "string" ||
          !/^[a-zA-Z0-9_-]+$/.test(data.session_id)) process.exit(0);
      const action = event === "session-start" ? data.source : data.trigger;
      const value = typeof action === "string" && /^[a-z-]+$/.test(action) ? action : "";
      const file = typeof data.transcript_path === "string" && /^\/[^\r\n\0]+\.jsonl$/.test(data.transcript_path)
        ? data.transcript_path : "";
      process.stdout.write(data.session_id + "\n" + value + "\n" + file);
    } catch {}
  ' "${hook_name}"
}

read_codex_window() {
  current=""
  [ -e "${CURRENT_FILE}" ] || return 0
  current=$(current_window_unsafe) || return 1
  case "${current}" in
    *[!a-zA-Z0-9_-]*) return 1 ;;
    w[0-9]*-*) ;;
    *) return 1 ;;
  esac
  source_file="${LOOP_DIR}/marks/${current}/codex"
  [ -f "${source_file}" ] && IFS= read -r owner <"${source_file}" && [ "${owner}" = "${session_id}" ]
}

unattributed() {
  mark_name=$1
  reason=$2
  case "${mark_name}" in
    --list|--window) exit 0 ;;
    *) : ;;
  esac
  if mkdir -p "${LOOP_DIR}" 2>/dev/null; then
    printf '%s %s %s\n' "$(date +%s)" "${mark_name}" "${reason}" >>"${LOOP_DIR}/unattributed.log" || :
  fi
  exit 0
}

prepare_direct() {
  operation=$1
  current=""
  if [ "${CLOSED_LOOP_CODEX:-}" != 1 ]; then
    claude_session=${NJBP_CLAUDE_SESSION_ID:-${CLAUDE_CODE_SESSION_ID:-}}
    if [ -n "${claude_session}" ]; then
      select_session "${claude_session}" claude || unattributed "${operation}" invalid-id
      return 0
    fi
    [ -n "${CODEX_THREAD_ID+x}${CODEX_SESSION_ID+x}${CODEX_TOOL_CALL_ID:-}" ] || return 0
  fi
  thread=${CODEX_THREAD_ID:-}
  session=${CODEX_SESSION_ID:-}
  [ -n "${thread}${session}" ] || unattributed "${operation}" missing-id
  if [ -n "${thread}" ] && [ -n "${session}" ] && [ "${thread}" != "${session}" ]; then
    unattributed "${operation}" conflicting-ids
  fi
  select_session "${thread:-${session}}" codex || unattributed "${operation}" invalid-id
  if [ "${operation}" = --list ]; then
    read_codex_window || exit 0
    return 0
  fi
  LOCK_ATTEMPTS=8
  mkdir -p "${LOOP_DIR}" || exit 0
  acquire_lock || unattributed "${operation}" lock-timeout
  read_codex_window || unattributed "${operation}" invalid-pointer
  if [ -n "${current}" ]; then
    [ "${operation}" != --window ] && is_window_closed "${current}" || return 0
    [ "${operation}" != closedAt ] || exit 0
  fi
  current=$(open_window_locked)
  [ "${operation}" != openedAt ] || exit 0
}

handle_session_hook() {
  hook_event=$1
  hook_client=$2
  command -v node >/dev/null 2>&1 || return 0
  fields=$(read_session_hook "${hook_event}" 2>/dev/null) || return 0
  {
    IFS= read -r hook_session || :
    IFS= read -r action || :
    IFS= read -r transcript_path || :
  } <<EOF
${fields}
EOF
  select_session "${hook_session}" "${hook_client}" || return 0
  if [ "${session_client}:${hook_event}" = "claude:session-start" ] && [ -n "${CLAUDE_ENV_FILE:-}" ]; then
    printf 'export NJBP_CLAUDE_SESSION_ID=%s\n' "${session_id}" >>"${CLAUDE_ENV_FILE}" || :
  fi
  LOCK_ATTEMPTS=8
  mkdir -p "${LOOP_DIR}"
  acquire_lock || return 0
  if [ "${session_client}" = "codex" ]; then
    read_codex_window || return 0
  else
    current=$(current_window_unsafe) || current=""
  fi
  if [ -n "${current}" ] && ! is_window_closed "${current}"; then
    record_session_source "${current}"
  fi

  case "${hook_event}:${action}" in
    session-end:*) close_window ;;
    session-start:clear|pre-compact:manual) open_window_locked >/dev/null ;;
    session-start:startup|session-start:resume)
      if [ -z "${current}" ] || is_window_closed "${current}"; then
        open_window_locked >/dev/null
      fi
      ;;
    session-start:*)
      if [ -z "${current}" ] || { [ "${session_client}" = "codex" ] && is_window_closed "${current}"; }; then
        open_window_locked >/dev/null
      fi
      ;;
    *) : ;;
  esac
  release_lock
}

# 窓が閉じた後に届いた作業は、次の窓のものであって最後の窓のものではない。セッションが終わった
# 後に着地したコミットは、終わったものへの遅れた脚注ではなく**何かの始まり**である —— そして
# 閉じた窓へ綴じると、その窓自身の終わりより後ろに打刻が並び、どんな区間も計算できなくなる。
#
# 終端の 2 つは、逆の理由で例外である。既に閉じた窓への `closedAt` は同じ事実の二度目であり、
# `openedAt` は開くこと自体が打刻するので、回してから打刻すると開きを二重に記録する。
stamp_mark() {
  name=$1
  id=$(current_window)
  if is_window_closed "${id}"; then
    case "${name}" in
      closedAt) return 0 ;;
      openedAt)
        open_window ensure >/dev/null
        return 0
        ;;
      *) id=$(open_window ensure) ;;
    esac
  fi
  dir="${LOOP_DIR}/marks/${id}"
  mkdir -p "${dir}"
  date +%s >>"${dir}/${name}"
}

case "${1:-}" in
  -h | --help)
    usage
    ;;
  --names)
    for known in ${KNOWN_MARKS}; do printf '%s\n' "${known}"; done
    ;;
  --window)
    prepare_direct "$1"
    printf '%s' "${current:-$(current_window)}"
    printf '\n'
    ;;
  --list)
    prepare_direct "$1"
    if [ "${session_client}" = "codex" ]; then
      [ -n "${current}" ] || exit 0
      id=${current}
    else
      id=$(current_window_unsafe) || exit 0
    fi
    dir="${LOOP_DIR}/marks/${id}"
    [ -d "${dir}" ] || exit 0
    for known in ${KNOWN_MARKS}; do
      file="${dir}/${known}"
      [ -f "${file}" ] || continue
      while IFS= read -r epoch; do
        [ -n "${epoch}" ] && printf '%s %s\n' "${known}" "${epoch}"
      done <"${file}"
    done
    ;;
  --hook)
    case "${3:-claude}" in
      claude|codex) handle_session_hook "${2:-}" "${3:-claude}" ;;
      *) : ;;
    esac
    exit 0
    ;;
  '')
    usage >&2
    exit 2
    ;;
  *)
    if is_known "$1"; then
      prepare_direct "$1"
      if [ "${session_client}" = "codex" ]; then
        mark_name=$1
        date +%s >>"${LOOP_DIR}/marks/${current}/${mark_name}"
      else
        stamp_mark "$1"
      fi
    else
      printf '知らない打刻です: %s\n' "$1" >&2
      printf '書ける名前: %s\n' "${KNOWN_MARKS}" >&2
      exit 2
    fi
    ;;
esac
