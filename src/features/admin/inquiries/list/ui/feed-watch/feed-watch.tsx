"use client";

import { useRouter } from "next/navigation";

import {
  INQUIRY_FEED_STREAM_TICKET_PATH,
  inquiryFeedEventSchema,
} from "@/adapters/client/api/inquiries";
import { useStream } from "@/adapters/client/stream/use-stream";
import { useOnlineStatus } from "@/capabilities/use-online-status";
import { ConnectionStatus } from "@/components/app-starter/connection-status/connection-status";

import { toFeedConnectionStatus } from "../../../connection-status";

/**
 * 更新のあった問い合わせを拾い、一覧を取り直す。
 *
 * @remarks
 * **届いた内容で一覧を書き換えません。** フィードは並び順を決める更新日時も他の列も運ばず、手元で
 * 行を差し替えると取り直した一覧と食い違います。
 *
 * **開始位置を渡しません。** 一覧の取得がフィードの位置を返さないため、購読は発券が束ねた位置から
 * 始まります。取りこぼした更新は次の更新で取り返されます（同 feature の [README](../../../README.md)）。
 * 取り直しを求められたときに再開の位置を返さないのも同じ理由で、購読はそれを見込んで自分で張り直します。
 */
export function AdminInquiryFeedWatch() {
  const router = useRouter();
  const online = useOnlineStatus();

  const { state } = useStream({
    ticketPath: INQUIRY_FEED_STREAM_TICKET_PATH,
    initialCursor: null,
    schema: inquiryFeedEventSchema,
    onEvents: () => {
      router.refresh();
    },
    onResync: () => {
      router.refresh();
    },
  });

  return <ConnectionStatus status={toFeedConnectionStatus(state, online)} />;
}
