import { z } from "zod";

import { gtmContainerIdValidator } from "./analytics/analytics.schema";
import { apiBaseUrlValidator, apiModeValidator } from "./api/api.schema";
import { findApplicationEnvironment } from "./application-environment";
import {
  authClientIdValidator,
  authIssuerValidator,
  authModeValidator,
  authRedirectUriValidator,
  authScopesValidator,
  authSessionSecretValidator,
  localSignInFileValidator,
  localSignInOriginValidator,
} from "./auth/auth.schema";
import { fixedNowValidator } from "./clock/clock.schema";
import {
  allowedOriginsValidator,
  maxUploadBytesValidator,
  maxUrlBytesValidator,
} from "./http/http.schema";
import { maintenanceModeValidator } from "./maintenance/maintenance.schema";
import { mediaOriginValidator } from "./media/media.schema";
import {
  otlpEndpointValidator,
  otlpExporterValidator,
  renderSpansValidator,
  serviceNameValidator,
} from "./observability/observability.schema";
import { indexableValidator, publicOriginValidator } from "./site/site.schema";

/**
 * 同梱の秘密値を許す環境。
 *
 * @remarks
 * 開発と CI の ENV ファイルが積む同梱値を通すための例外です。`APP_ENV` の未指定は許しません
 * —— 未指定は `null` で返り、`local` にも `ci` にも一致しないためです。
 *
 * @returns 同梱の秘密値を許すか
 */
function allowsShippedSecrets(): boolean {
  const environment = findApplicationEnvironment();

  return environment === "local" || environment === "ci";
}

const environmentSchema = z.object({
  APP_API_BASE_URL: apiBaseUrlValidator(),
  APP_API_MODE: apiModeValidator(),
  APP_MAINTENANCE_MODE: maintenanceModeValidator(),
  CLOCK_FIXED_NOW: fixedNowValidator(),
  MEDIA_ORIGIN: mediaOriginValidator(),
  OBS_SERVICE_NAME: serviceNameValidator(),
  OTEL_EXPORTER_OTLP_ENDPOINT: otlpEndpointValidator(),
  OBS_TRACES_EXPORTER: otlpExporterValidator(),
  OBS_METRICS_EXPORTER: otlpExporterValidator(),
  OBS_LOGS_EXPORTER: otlpExporterValidator(),
  OBS_RENDER_SPANS: renderSpansValidator(),
  AUTH_MODE: authModeValidator(),
  AUTH_ISSUER: authIssuerValidator(),
  AUTH_CLIENT_ID: authClientIdValidator(),
  AUTH_REDIRECT_URI: authRedirectUriValidator(),
  AUTH_SCOPES: authScopesValidator(),
  AUTH_SESSION_SECRET: authSessionSecretValidator(allowsShippedSecrets()),
  AUTH_LOCAL_SIGN_IN_ORIGIN: localSignInOriginValidator,
  AUTH_LOCAL_SIGN_IN_CA_FILE: localSignInFileValidator,
  AUTH_LOCAL_SIGN_IN_KEY_FILE: localSignInFileValidator,
  NEXT_PUBLIC_HTTP_MAX_URL_BYTES: maxUrlBytesValidator(),
  NEXT_PUBLIC_HTTP_MAX_UPLOAD_BYTES: maxUploadBytesValidator(),
  HTTP_ALLOWED_ORIGINS: allowedOriginsValidator(),
  SITE_PUBLIC_ORIGIN: publicOriginValidator(),
  SITE_INDEXABLE: indexableValidator(),
  NEXT_PUBLIC_ANALYTICS_GTM_CONTAINER_ID: gtmContainerIdValidator(),
});

export type Environment = z.infer<typeof environmentSchema>;

let cachedEnvironment: Environment | undefined;

/**
 * 指定された環境変数セットを検証し、型付きの値へ変換する。
 *
 * この関数は config カーネル内部だけで用いる。本番の singleton は
 * {@link getEnvironment} を通じて同じ評価結果を共有する。
 *
 * @param environment - 検証する環境変数セット
 * @returns 型付きに変換した {@link Environment}
 */
function parseEnvironment(environment: NodeJS.ProcessEnv): Environment {
  const result = environmentSchema.safeParse(environment);

  if (result.success) {
    const values = result.data;
    const settings = [
      values.AUTH_LOCAL_SIGN_IN_ORIGIN,
      values.AUTH_LOCAL_SIGN_IN_CA_FILE,
      values.AUTH_LOCAL_SIGN_IN_KEY_FILE,
    ];
    if (settings.some(Boolean)) {
      // ローカル専用認証の戻り先をループバックに限定する。この制約を変えるときに除外を外す。
      const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]); // DevSkim: ignore DS162092
      if (
        !settings.every(Boolean) ||
        findApplicationEnvironment() !== "local" ||
        values.AUTH_MODE !== "idp" ||
        values.APP_API_MODE !== "live" ||
        !localHosts.has(new URL(values.AUTH_REDIRECT_URI).hostname)
      ) {
        throw new Error(
          "AUTH_LOCAL_SIGN_IN_* はローカルの実 API 接続で3項目を揃え、認証の戻り先をループバックに設定してください",
        );
      }
    }
    return values;
  }

  const fields = result.error.issues.map((issue) => issue.path.join(".")).join(", ");
  throw new Error(`環境変数が不足しているか不正です: ${fields}`);
}

/**
 * プロセス内で一度だけ全 ENV を検証した結果を返す。
 *
 * `loadEnvironment()` が `env/.env.<APP_ENV>` を `process.env` へ読み込んだ後に初めて
 * 呼ぶことを前提とする。ESM の module cache とこのキャッシュにより、目的別 Config は
 * 同一の不変な評価結果を共有する。
 *
 * @returns 検証済みの {@link Environment}
 */
export function getEnvironment(): Environment {
  cachedEnvironment ??= parseEnvironment(process.env);
  return cachedEnvironment;
}

/**
 * build 境界で ENV の全量検証だけを実行する。
 *
 * 値の利用は行わず、必須値の欠落・形式不正を Next.js の build failure として返す。
 */
export function validateEnvironment(): void {
  getEnvironment();
}
