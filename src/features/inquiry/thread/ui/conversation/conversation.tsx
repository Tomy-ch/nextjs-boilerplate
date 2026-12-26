"use client";

import { useRouter } from "next/navigation";
import { useActionState, useCallback, useEffect, useOptimistic, useRef, useState } from "react";

import {
  INQUIRY_STREAM_TICKET_PATH,
  inquiryConversationEventSchema,
  toInquiryMessage,
} from "@/adapters/client/api/inquiries";
import { toStreamCursor } from "@/adapters/client/stream/cursor";
import { useStream } from "@/adapters/client/stream/use-stream";
import { useOnlineStatus } from "@/capabilities/use-online-status";
import { ConnectionStatus } from "@/components/app-starter/connection-status/connection-status";
import { FormFeedback } from "@/components/app-starter/form-feedback/form-feedback";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerViewport,
} from "@/components/design-system/container/message-scroller/message-scroller";
import { useSubmissionKey } from "@/components/use-submission-key";
import { idleActionState } from "@/model/action-state";
import type { ConflictMeaning } from "@/model/idempotency-key";
import { mergeMessages, pruneApplied, toConversationDays } from "@/model/inquiry/conversation";
import type { InquiryHistory, InquiryMessage } from "@/model/inquiry/inquiry";

import { sendInquiryMessageAction } from "../../../actions";
import { toConnectionStatus } from "../../../connection-status";
import { INQUIRY_BODY_FIELD } from "../../../form-names";
import { InquiryComposer } from "../composer/composer";
import { type InquiryDraft, InquiryMessageList } from "../message-list/message-list";

/** 受け取ったものがまだ 1 件も無い状態。描画のたびに新しい配列を作らない。 */
const NO_MESSAGES: readonly InquiryMessage[] = [];

/** 送信中のものがまだ 1 件も無い状態。 */
const NO_PENDING: readonly InquiryDraft[] = [];

const VIEWPORT_LABEL = "サポートとのやり取り";

const EMPTY_MESSAGE = "まだやり取りはありません。ご用件をお送りください。";

const FAILURE_TITLE = "送信できませんでした";

/**
 * 投稿の契約が競合（409）を何に充てているか。
 *
 * @remarks
 * 同じ鍵の投稿が処理中であることだけ（[機能要件](../../../../../../docs/spec/route/shop/mypage/inquiry/page.function.md)）。
 */
const POST_CONFLICT = "in-progress" satisfies ConflictMeaning;

/** `InquiryConversation` の props。 */
export type InquiryConversationProps = {
  /** 取得した正本と、購読の開始位置。 */
  history: InquiryHistory;
};

/**
 * やり取りの表示と送信。
 *
 * @remarks
 * **正本は props で届き、続きだけをここが持ちます。** 購読の対象が無い（問い合わせ未作成の）間は
 * 購読を始めません。方針は同 feature の [README](../../../README.md) の Operations。
 */
export function InquiryConversation({ history }: InquiryConversationProps) {
  const router = useRouter();
  const online = useOnlineStatus();

  const [appended, setAppended] = useState<readonly InquiryMessage[]>(NO_MESSAGES);
  const [state, formAction, pending] = useActionState(sendInquiryMessageAction, idleActionState());
  const [sending, addSending] = useOptimistic<readonly InquiryDraft[], InquiryDraft>(
    NO_PENDING,
    (current, draft) => [...current, draft],
  );
  const { idempotencyKey, keyRef, outcomeOpen } = useSubmissionKey(state, {
    conflict: POST_CONFLICT,
  });
  const retaking = useRef(false);

  const { state: streamState, resume } = useStream({
    ticketPath: INQUIRY_STREAM_TICKET_PATH,
    initialCursor: toStreamCursor(history.streamCursor),
    schema: inquiryConversationEventSchema,
    enabled: history.inquiryId !== null,
    onEvents: (events) => {
      setAppended((current) => [...current, ...events.map(toInquiryMessage)]);
    },
    onResync: () => {
      retaking.current = true;
      router.refresh();
    },
  });

  const applied = useRef(history.streamCursor);

  useEffect(() => {
    // 求めた取り直しは、位置が動かない正本で返ることがある。位置の変化だけを合図にすると、
    // その往復では誰も再開を告げず、購読は張り直しを待ったまま止まる。
    if (!retaking.current && applied.current === history.streamCursor) {
      return;
    }

    retaking.current = false;
    applied.current = history.streamCursor;
    setAppended((current) => pruneApplied(current, history.streamCursor));
    resume(toStreamCursor(history.streamCursor));
  }, [history, resume]);

  const send = useCallback(
    (formData: FormData) => {
      const body = formData.get(INQUIRY_BODY_FIELD);

      /* istanbul ignore next -- 送信欄を持つ form が送るため、欠けることも File になることも無い。TS の絞り込みのためだけの分岐。 */
      addSending({ id: idempotencyKey, body: typeof body === "string" ? body : "" });
      formAction(formData);
    },
    [addSending, formAction, idempotencyKey],
  );

  const messages = mergeMessages(history.messages, appended);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex justify-center">
        <ConnectionStatus
          status={toConnectionStatus(streamState, {
            online,
            subscribing: history.inquiryId !== null,
          })}
        />
      </div>

      <MessageScroller className="min-h-0 flex-1">
        <MessageScrollerViewport aria-label={VIEWPORT_LABEL} className="px-1">
          <MessageScrollerContent>
            {messages.length === 0 && sending.length === 0 ? (
              <p className="py-8 text-center text-muted-foreground">{EMPTY_MESSAGE}</p>
            ) : (
              <InquiryMessageList days={toConversationDays(messages)} pending={sending} />
            )}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton />
      </MessageScroller>

      {state.status === "error" && state.formError !== null ? (
        <FormFeedback description={state.formError} title={FAILURE_TITLE} variant="destructive" />
      ) : null}

      <InquiryComposer
        action={send}
        idempotencyKey={idempotencyKey}
        keyRef={keyRef}
        outcomeOpen={outcomeOpen}
        pending={pending}
        state={state}
      />
    </div>
  );
}
