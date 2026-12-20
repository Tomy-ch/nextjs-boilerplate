import type { StreamState } from "@/adapters/client/stream/subscription";
import { STREAM_STOP_REASON } from "@/adapters/client/stream/subscription";
import {
  CONNECTION_STATUS,
  type ConnectionStatusValue,
} from "@/components/app-starter/connection-status/connection-status.definition";

/** 購読の状態を読むときの、画面の側の事情。 */
export type ConnectionContext = {
  /** 回線が繋がっているか。 */
  readonly online: boolean;
  /** 購読する対象があるか。最初の 1 通を送るまでは無い。 */
  readonly subscribing: boolean;
};

/**
 * 購読の状態を、画面へ出す 1 語へ写す。
 *
 * @remarks
 * 購読対象がなければ待機中とします。購読対象がある場合は、ストリームの状態より先に回線の有無を見ます
 * （[画面要件](../../../docs/spec/route/shop/mypage/inquiry/page.screen.md)）。
 *
 * @param state - 購読ストリームの現在の状態。
 * @param context - 画面側の事情（{@link ConnectionContext}）。
 * @returns 画面へ出す接続状態の 1 語。
 */
export function toConnectionStatus(
  state: StreamState,
  { online, subscribing }: ConnectionContext,
): ConnectionStatusValue {
  if (!subscribing) {
    return CONNECTION_STATUS.SUSPENDED;
  }

  if (!online) {
    return CONNECTION_STATUS.OFFLINE;
  }

  if (state.kind === "stopped") {
    if (state.reason === STREAM_STOP_REASON.unauthenticated) {
      return CONNECTION_STATUS.EXPIRED;
    }

    return state.reason === STREAM_STOP_REASON.absent
      ? CONNECTION_STATUS.SUSPENDED
      : CONNECTION_STATUS.HALTED;
  }

  if (state.kind === "open") {
    return CONNECTION_STATUS.RECEIVING;
  }

  return state.kind === "connecting"
    ? CONNECTION_STATUS.CONNECTING
    : CONNECTION_STATUS.RECONNECTING;
}
