import { Skeleton } from "@/components/design-system/status/skeleton/skeleton";
import { APP_SHELL_HEADER_HEIGHT } from "@/components/shell/app-shell/app-shell.definition";
import { LoadingAnnouncement } from "@/components/shell/loading-announcer/loading-announcer";
import { withPartSpan } from "@/observability/render-span";

/**
 * 待機中に並べる吹き出しの数。
 *
 * @remarks
 * 何通あるかは取得しないと分かりません。枠の高さは器が決めているため、ここが決めるのは
 * 「枠の中にいくつ置くか」だけで、実際の通数と違っても外枠は動きません。
 */
export const PLACEHOLDER_MESSAGES = 4;

const MESSAGES = Array.from({ length: PLACEHOLDER_MESSAGES }, (_, index) => index);

/** 送信欄の高さ。出来上がりの `rows={3}` と同じ見え方にする。 */
const COMPOSER_HEIGHT = "h-24";

/**
 * 問い合わせの待機表示。出来上がりと同じ高さの器を先に置き、やり取りが届いても送信欄が
 * 動かないようにします（[画面要件](../../../../../../docs/spec/route/shop/mypage/inquiry/page.screen.md)）。
 */
export const InquiryThreadSkeleton = withPartSpan(
  "features/inquiry/thread/ui/skeleton/skeleton",
  () => {
    return (
      <div
        aria-hidden="true"
        className="flex min-h-0 flex-col gap-4"
        style={{ height: `calc(100dvh - ${APP_SHELL_HEADER_HEIGHT}px - 2rem)` }}
      >
        <LoadingAnnouncement />
        <div className="flex flex-1 flex-col justify-end gap-4">
          {MESSAGES.map((index) => (
            <Skeleton
              className={index % 2 === 0 ? "h-12 w-3/5" : "h-12 w-3/5 self-end"}
              key={index}
            />
          ))}
        </div>
        <Skeleton className={`w-full ${COMPOSER_HEIGHT}`} />
      </div>
    );
  },
);
