import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

import { isDevelopmentOnlyEndpointOpen } from "./src/config/application-environment";
import { isServedOverTls } from "./src/config/auth/auth.schema";
import { getEnvironment, validateEnvironment } from "./src/config/environment";
import { loadEnvironment } from "./src/config/load-environment";
import { buildSecurityHeaders } from "./src/config/security-headers/security-headers";

/** すべての環境で route として扱う拡張子。 */
const ROUTE_EXTENSIONS = ["tsx", "ts"];

/**
 * 開発専用の route が名乗る拡張子。
 *
 * @remarks
 * 実行時の判定（`isDevelopmentAccessAllowed()`）と二重にしてあります。build から外れていれば、
 * `APP_ENV` を取り違えても面そのものが存在しません。
 */
const DEVELOPMENT_ROUTE_EXTENSIONS = ["dev.tsx", "dev.ts"];

/**
 * 要求本体のうち、送るファイル以外が占めるぶんの余裕。
 *
 * @remarks
 * 要求本体は、ファイル本体に multipart の境界・ヘッダ・項目のメタデータが加わります。上限
 * ちょうどのファイルが落ちない余裕を足します。
 */
const REQUEST_ENVELOPE_BYTES = 32 * 1024;

/**
 * Next.js の build / 開発サーバー初期化時に ENV を読み込み、全量検証してから設定を返す。
 *
 * @param phase - Next.js が渡す実行局面（開発サーバーは `PHASE_DEVELOPMENT_SERVER`）
 * @returns 検証済みの環境から組み立てた設定
 * @throws `APP_ENV` が無い・env ファイルを読めないとき、または環境変数の検証に失敗したとき
 */
const nextConfig = async (phase: string): Promise<NextConfig> => {
  loadEnvironment();
  validateEnvironment();

  const environment = getEnvironment();
  const mediaOrigin = new URL(environment.MEDIA_ORIGIN);

  return {
    // 静的な殻と動的な穴に分けて配る。**segment config（`export const dynamic`）とは併存しない。**
    cacheComponents: true,
    // リクエストをまたいで残す取得の寿命。取得の口は profile の名前だけを名乗り、秒数はここが持つ。
    cacheLife: {
      // 更新しないマスタ。**`expire` を置かない** —— 既定 profile の「期限なし」を継ぐ（書き出される
      // 1 年は期限なしを表す値）。
      masters: {
        // 5 分。30 秒を下回ると殻から外れる。
        stale: 60 * 5,
        // 1 日。無効化の口を持たないため、古さの上限はこの値だけ。
        revalidate: 60 * 60 * 24,
      },
    },
    // 印（`"use memo"`）を付けた component だけを React Compiler へ通す。対象の宣言は component 側が持つ。
    reactCompiler: { compilationMode: "annotation" },
    // 要求の内容に依らないヘッダは全経路へ静的に付ける。`src/proxy.ts` で足すと前捌きを通る
    // 経路にしか載らず、静的に配れる応答が漏れる。
    async headers() {
      return [
        {
          source: "/:path*",
          headers: buildSecurityHeaders({
            apiOrigin: environment.APP_API_BASE_URL,
            mediaOrigin: environment.MEDIA_ORIGIN,
            authIssuer: environment.AUTH_ISSUER,
            servesOverTls: isServedOverTls(environment.AUTH_REDIRECT_URI),
            development: phase === PHASE_DEVELOPMENT_SERVER,
            gtmContainerId: environment.NEXT_PUBLIC_ANALYTICS_GTM_CONTAINER_ID,
          }),
        },
      ];
    },
    poweredByHeader: false,
    // 規約は `BEGIN:nextjs-agent-rules` の範囲の外に置く（`false` でもその範囲は消される）。
    agentRules: false,
    // `APP_ENV` が明示されていない build も開発ではない側へ倒す。判定は
    // `isDevelopmentOnlyEndpointOpen()` が持ち、実行時の判定と同じ 1 つの条件を見る。
    pageExtensions: isDevelopmentOnlyEndpointOpen()
      ? [...DEVELOPMENT_ROUTE_EXTENSIONS, ...ROUTE_EXTENSIONS]
      : ROUTE_EXTENSIONS,
    experimental: {
      // server の object と秘密値を Client Component へ渡した時点で落とす。**環境で切り替えない** ——
      // 検証する React と配る React が食い違う（費用は docs/design/security.md）。
      taint: true,
      serverActions: {
        // 上限の出所は env の 1 行で、ここは封筒のぶんを足すだけにする。単位付きの文字列で
        // 書き直すと同じ閾値が 2 か所に現れ、片方だけ動かせる状態になる。
        //
        // **この上限は全 Server Action へ及ぶ。** Next.js は action ごとの上限を持たないため、
        // ファイルのために上げた値がテキストしか受け取らない口にも効く。
        bodySizeLimit: environment.NEXT_PUBLIC_HTTP_MAX_UPLOAD_BYTES + REQUEST_ENVELOPE_BYTES,
      },
    },
    images: {
      // 許可は検証済みの ENV から組み立てる。ワイルドカードは使わない（許可した host は任意のパスを
      // 取りに行ける相手になる）。
      remotePatterns: [
        {
          protocol: mediaOrigin.protocol === "https:" ? "https" : "http",
          hostname: mediaOrigin.hostname,
          port: mediaOrigin.port,
          pathname: "/**",
        },
      ],
    },
  };
};

export default nextConfig;
