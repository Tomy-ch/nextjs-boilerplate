#!/bin/sh
set -eu

if [ "$#" -ne 3 ]; then
    printf '%s\n' '使い方: sh .codex/http-probe.sh {status|get|head} PORT /PATH' >&2
    exit 2
fi

mode=$1
port=$2
path=$3

case "$port" in
    ''|*[!0123456789]*) exit 2 ;;
    *) ;;
esac
if [ "${#port}" -gt 5 ] || [ "$port" -lt 1 ] || [ "$port" -gt 65535 ]; then
    exit 2
fi
case "$path" in
    /*) ;;
    *) exit 2 ;;
esac

case "$mode" in
    status) set -- --output /dev/null --write-out '%{http_code}\n' ;;
    get) set -- --fail ;;
    head) set -- --fail --head ;;
    *) exit 2 ;;
esac

exec curl -q --noproxy '*' --globoff --proto '=http' --max-time 15 \
    --silent --show-error "$@" --url "http://127.0.0.1:$port$path"
