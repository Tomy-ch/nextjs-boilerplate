import { Skeleton } from "@/components/design-system/status/skeleton/skeleton";
import { LoadingAnnouncement } from "@/components/shell/loading-announcer/loading-announcer";

/** カテゴリを読む間、入力欄の形だけを表示する。 */
export function BulkIssueSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-8">
      <LoadingAnnouncement />
      <div className="grid gap-3">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-10 w-full sm:max-w-md" />
      </div>
      <div className="grid gap-3">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-10 w-full sm:max-w-md" />
      </div>
      <div className="grid gap-3">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-10 w-full sm:max-w-md" />
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-10 w-32" />
        <Skeleton className="h-10 w-24" />
      </div>
    </div>
  );
}
