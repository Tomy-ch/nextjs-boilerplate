import { z } from "zod";

/** signal exporter の有効化値型です。 */
export type OtelExporter = "otlp" | "none" | "";

/** signal exporter の有効化値です。 */
export const OtelExporter: Readonly<Record<"OTLP" | "NONE" | "DISABLED", OtelExporter>> = {
  OTLP: "otlp",
  NONE: "none",
  DISABLED: "",
};

const httpUrl = z.url().refine(
  (value) => {
    const protocol = new URL(value).protocol;
    return protocol === "http:" || protocol === "https:";
  },
  { error: "http または https の URL を指定してください" },
);

const exporter = z
  .enum([OtelExporter.OTLP, OtelExporter.NONE])
  .or(z.literal(OtelExporter.DISABLED))
  .default(OtelExporter.NONE);

/** 描画を span に載せる範囲の値型です。 */
export type RenderSpanScope = "none" | "screen" | "part";

/** 描画を span に載せる範囲の値です。 */
export const RenderSpanScope: Readonly<Record<Uppercase<RenderSpanScope>, RenderSpanScope>> = {
  NONE: "none",
  SCREEN: "screen",
  PART: "part",
};

const renderSpans = z
  .enum([RenderSpanScope.NONE, RenderSpanScope.SCREEN, RenderSpanScope.PART])
  .default(RenderSpanScope.SCREEN);

/**
 * OTLP exporter の endpoint を検証する。
 *
 * @returns OTLP endpoint の検証器
 */
export function otlpEndpointValidator() {
  return httpUrl;
}

/**
 * signal 別 exporter の有効化値を検証する。空文字列と none は無効として扱う。
 *
 * @returns exporter 有効化値の検証器
 */
export function otlpExporterValidator() {
  return exporter;
}

/**
 * 描画を span に載せる範囲を検証する。
 *
 * @remarks
 * 既定を `screen` にするのは、画面の最上位だけで外向きの通信を画面へ結び付けられるためです。
 * `part` は描画する部品の数だけ span が増えます（[README](../../observability/README.md#rendering-instrumentation)）。
 *
 * @returns 描画 span の範囲の検証器
 */
export function renderSpansValidator() {
  return renderSpans;
}

/**
 * テレメトリの発信元を表す service 名を検証する。
 *
 * @returns service 名の検証器
 */
export function serviceNameValidator() {
  return z.string().min(1);
}

export type ObservabilityEnvironment = {
  OBS_SERVICE_NAME: z.infer<ReturnType<typeof serviceNameValidator>>;
  OTEL_EXPORTER_OTLP_ENDPOINT: z.infer<ReturnType<typeof otlpEndpointValidator>>;
  OBS_TRACES_EXPORTER: z.infer<ReturnType<typeof otlpExporterValidator>>;
  OBS_METRICS_EXPORTER: z.infer<ReturnType<typeof otlpExporterValidator>>;
  OBS_LOGS_EXPORTER: z.infer<ReturnType<typeof otlpExporterValidator>>;
  OBS_RENDER_SPANS: z.infer<ReturnType<typeof renderSpansValidator>>;
};
