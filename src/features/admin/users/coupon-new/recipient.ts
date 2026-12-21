import type { ManagedUser, UserId } from "@/model/user/user";

import { displayNameOf } from "../display-name";

/** 発行の画面が受給者について持つもの。 */
export type IssueRecipient = {
  readonly id: UserId;
  readonly name: string;
  readonly email: string;
  readonly withdrawn: boolean;
};

/**
 * 利用者を、発行の画面へ渡す受給者の形へ写す。
 *
 * @remarks
 * 表示と発行の確認に必要な項目だけを受給者の形に揃えます。確認ダイアログへ渡すのは ID と名前です。
 *
 * @param user - 読んだ利用者
 * @returns 発行の画面へ渡す受給者
 */
export function toIssueRecipient(user: ManagedUser): IssueRecipient {
  return {
    id: user.id,
    name: displayNameOf(user),
    email: user.email,
    withdrawn: user.deletedAt !== null,
  };
}
