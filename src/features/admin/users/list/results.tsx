import { getManagedUserPage } from "@/adapters/server/api/users";
import { toPageCount } from "@/model/pagination";
import { toPageLinks } from "../../page-window";
import { OffsetPagination } from "../../ui/offset-pagination/offset-pagination";
import type { WithdrawUserAction } from "./form-state";
import { type AdminUserListLocation, toActiveParam, toUserListHref } from "./query";
import { toAdminUserRows } from "./row";
import { WithdrawableUserList } from "./ui/withdrawable-list/withdrawable-list";

/** `AdminUserResults` の props。 */
export type AdminUserResultsProps = {
  /** URL が表す、いま見ている場所。 */
  location: AdminUserListLocation;
  /** 1 ページに並べる件数。 */
  perPage: number;
  /** 退会の送信先。 */
  withdrawAction: WithdrawUserAction;
};

/**
 * 条件に一致する 1 ページぶんの利用者。
 *
 * @remarks
 * 取り直す範囲の区切りは [`AdminUserListPageContent`](./page-content.tsx) が持ちます。
 *
 * @param props - いま見ている場所・1 ページの件数・退会の送信先
 */
export async function AdminUserResults({
  location,
  perPage,
  withdrawAction,
}: AdminUserResultsProps) {
  const active = toActiveParam(location.scope);
  const page = await getManagedUserPage({
    page: location.page,
    perPage,
    ...(active === undefined ? {} : { active }),
  });

  return (
    <WithdrawableUserList
      items={toAdminUserRows(page.items)}
      pagination={
        <OffsetPagination
          label="利用者一覧のページ送り"
          links={toPageLinks(location.page, toPageCount(page.total, page.perPage), (target) =>
            toUserListHref({ scope: location.scope, page: target }),
          )}
        />
      }
      withdrawAction={withdrawAction}
    />
  );
}
