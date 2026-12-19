import "server-only";

import {
  ATTR_EXCEPTION_MESSAGE,
  ATTR_EXCEPTION_TYPE,
  ATTR_HTTP_RESPONSE_STATUS_CODE,
  ATTR_SERVICE_NAME,
  ATTR_URL_FULL,
} from "@opentelemetry/semantic-conventions";
import { z } from "zod";

import { getObservabilityConfig } from "@/config/observability/observability.server";
import { type LogFields, REDACTED, REDACTED_FIELD_NAMES } from "@/logging/logger";
import { getLogger, reportQuietly } from "@/logging/logging.server";
import { getSignalEndpoint, OtelSignal } from "@/observability/initialize.server";

/**
 * 1 回の送信に許すバイト数。
 *
 * @remarks
 * ブラウザ側が 1 回に載せる span の数（`MAX_EXPORT_BATCH_SIZE`）を切っているので、その最大が
 * 収まる大きさで置いています。超過の判定は `readJsonBody` が持ちます。
 */
export const MAX_TRACE_EXPORT_BYTES = 128 * 1024;

/**
 * 1 回の送信に許す `resourceSpans` の数。
 *
 * @remarks
 * 上限は受け手が決めた値で、`docs/design/observability.md#the-relay-endpoints` が持ちます。
 */
const MAX_RESOURCE_SPANS = 4;

const attribute = z.looseObject({ key: z.string(), value: z.unknown().optional() });

const span = z.looseObject({ attributes: z.array(attribute).optional() });

const TraceExport = z.looseObject({
  resourceSpans: z
    .array(
      z.looseObject({
        resource: z.looseObject({ attributes: z.array(attribute).optional() }).optional(),
        scopeSpans: z.array(z.looseObject({ spans: z.array(span).optional() })).optional(),
      }),
    )
    .min(1)
    .max(MAX_RESOURCE_SPANS),
});

/** ブラウザが送ってきた OTLP の span 群。 */
export type TraceExport = z.infer<typeof TraceExport>;

/**
 * 中継が受け取った本体を、OTLP の封筒として検証する。
 *
 * @remarks
 * 中継が扱うエンベロープの形を確かめます。OTLP としての span の妥当性は collector が判断します。
 *
 * @param value - 読み込まれた本体
 * @returns OTLP の封筒に見えない本体では `undefined`
 */
export function parseTraceExport(value: unknown): TraceExport | undefined {
  const parsed = TraceExport.safeParse(value);

  return parsed.success ? parsed.data : undefined;
}

/**
 * ブラウザが作った span を collector へ中継する。
 *
 * @remarks
 * **service 名はここで上書きします。** 名乗りをそのまま通すと、誰でも任意の service の trace へ
 * span を書けます。ブラウザは自分がどの service の一部かを知る必要がなく、知っているのはこちらです。
 *
 * trace が無効な構成では送りません。collector の endpoint をブラウザへ出さないので、送るか捨てるかを
 * 決められるのはこちら側だけです。
 *
 * 送る前に、秘匿名の属性値の伏せ字と `url.full` のクエリ除去を掛けます。
 *
 * **渡せなかったことを呼び出し元へ持ち出しません。** collector が落ちていることは中継の口の失敗では
 * なく、送り手（exporter）はどのみち再送しません。投げ直すと、観測基盤の不調がそのまま無認証の口の
 * 500 になります。
 *
 * @param traces - collector へ中継する OTLP の span 群
 */
export async function forwardTraceExport(traces: TraceExport): Promise<void> {
  const config = getObservabilityConfig();

  if (!config.tracesEnabled) {
    return;
  }

  try {
    const response = await fetch(getSignalEndpoint(config.otlpEndpoint, OtelSignal.TRACES), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(redactAttributes(withServiceName(traces, config.serviceName))),
    });

    if (!response.ok) {
      reportFailure({ [ATTR_HTTP_RESPONSE_STATUS_CODE]: response.status });
    }
  } catch (error) {
    reportFailure({
      [ATTR_EXCEPTION_TYPE]: error instanceof Error ? error.name : "UnknownError",
      [ATTR_EXCEPTION_MESSAGE]: String(error),
    });
  }
}

/**
 * 渡せなかったことを記録する。記録できないことで中継の応答まで変えない。
 *
 * @param fields - ログへ添える追加のフィールド
 */
function reportFailure(fields: LogFields): void {
  reportQuietly(() => {
    getLogger().warn("ブラウザの span を collector へ渡せませんでした", fields);
  });
}

/**
 * collector に渡す前に、ブラウザ span の属性から伏せる情報を除く。
 *
 * @remarks
 * **ここで掛けるのは、ここが全部を通る唯一の場所だからです。** ブラウザ側で掛けても、送信者は
 * 差し替えられるので受け側の根拠になりません。
 *
 * **名前の表は `logging` が持ちます。** ログと span へ同じ redaction を掛けるので、表が 2 つに
 * 割れると片方だけが緩みます。
 *
 * @param traces - 伏せる対象を含みうる OTLP 封筒
 * @returns 伏せ字と URL クエリの除去を適用した OTLP 封筒
 */
function redactAttributes(traces: TraceExport): TraceExport {
  return {
    ...traces,
    resourceSpans: traces.resourceSpans.map((resourceSpan) => ({
      ...resourceSpan,
      scopeSpans: resourceSpan.scopeSpans?.map((scopeSpan) => ({
        ...scopeSpan,
        spans: scopeSpan.spans?.map((item) => ({
          ...item,
          attributes: item.attributes?.map((spanAttribute) =>
            redactUrlQuery(censorSecret(spanAttribute)),
          ),
        })),
      })),
    })),
  };
}

/**
 * 伏せる名前の属性なら値を差し替える。
 *
 * @param item - 検査する属性
 * @returns 伏せる名前なら値を置き換えた属性、そうでなければ元の属性
 */
function censorSecret(item: z.infer<typeof attribute>): z.infer<typeof attribute> {
  return REDACTED_FIELD_NAMES.includes(item.key.toLowerCase())
    ? { ...item, value: { stringValue: REDACTED } }
    : item;
}

/**
 * span の `url.full` からクエリだけを除く。
 *
 * @param item - 検査する OTLP 属性
 * @returns URL が文字列ならクエリを除いた属性、それ以外は元の属性
 */
function redactUrlQuery(item: z.infer<typeof attribute>): z.infer<typeof attribute> {
  const { value } = item;
  if (
    item.key !== ATTR_URL_FULL ||
    typeof value !== "object" ||
    value === null ||
    !("stringValue" in value) ||
    typeof value.stringValue !== "string"
  ) {
    return item;
  }

  return {
    ...item,
    value: { ...value, stringValue: value.stringValue.replace(/^([^?#]*)\?[^#]*/, "$1") },
  };
}

/**
 * 各 resource の service 名を、このアプリが名乗っているものへ揃える。
 *
 * @param traces - 書き換え対象の OTLP 封筒
 * @param serviceName - 揃える先の service 名
 * @returns service 名を揃えた OTLP 封筒
 */
function withServiceName(traces: TraceExport, serviceName: string): TraceExport {
  return {
    ...traces,
    resourceSpans: traces.resourceSpans.map((resourceSpan) => ({
      ...resourceSpan,
      resource: {
        ...resourceSpan.resource,
        attributes: [
          ...(resourceSpan.resource?.attributes ?? []).filter(
            (item) => item.key !== ATTR_SERVICE_NAME,
          ),
          { key: ATTR_SERVICE_NAME, value: { stringValue: serviceName } },
        ],
      },
    })),
  };
}
