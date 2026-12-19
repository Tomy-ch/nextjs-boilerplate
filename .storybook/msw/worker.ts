import { setupWorker } from "msw/browser";

import { shouldWarnUnhandled } from "../lib/unhandled-request";
import { handlers } from "./handlers";

const worker = setupWorker(...handlers);

let started: Promise<unknown> | undefined;

/**
 * 取得を横取りする service worker を立てる。
 *
 * @remarks
 * story を描く前に待ちます。相対 URL での登録と、起動に失敗した場合の扱いは .storybook/README.md を参照。
 */
export function startMockWorker(): Promise<unknown> {
  started ??= worker
    .start({
      serviceWorker: { url: "./mockServiceWorker.js" },
      onUnhandledRequest: (request, print) => {
        if (shouldWarnUnhandled(request.url)) {
          print.warning();
        }
      },
      quiet: true,
    })
    .catch((error: unknown) => {
      console.error("[storybook] 取得を横取りする service worker を立てられませんでした", error);
    });

  return started;
}
