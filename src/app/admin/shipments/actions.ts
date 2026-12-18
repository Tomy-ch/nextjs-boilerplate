"use server";

import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";

import { deliverPurchase, shipPurchase } from "@/adapters/server/api/purchases";
import { findAppError, isUnauthenticated } from "@/errors/app-error";
import { ErrorKind } from "@/errors/error-kind";
import { ADMIN_SHIPMENT_QUEUE_PATH } from "@/features/admin/paths";
import { SHIPMENT_FORM_NAMES } from "@/features/admin/shipments/form-names";
import {
  DELIVERY_CONFLICT_MESSAGE,
  type DeliveryState,
  SHIPMENT_CONFLICT_MESSAGE,
  SHIPMENT_TARGET_LOST_MESSAGE,
  type ShipmentState,
} from "@/features/admin/shipments/form-state";
import { loginPath } from "@/features/auth/facade/paths";
import {
  actionStateFromError,
  failedActionState,
  succeededActionState,
} from "@/model/action-state";
import { assertAdmin } from "../assert-admin";

/**
 * 送信から発送する購入を取り出す。1 件も載っていなければ空の並び。
 *
 * @param formData - 発送・配達の送信内容。
 * @returns 文字列として読めた購入コードだけを並べたもの。
 */
function readPurchaseCodes(formData: FormData): readonly string[] {
  return formData
    .getAll(SHIPMENT_FORM_NAMES.purchaseCode)
    .flatMap((value) => (typeof value === "string" && value !== "" ? [value] : []));
}

/** 順に送った結果。打ち切ったときも、そこまでに通った件数を持つ。 */
type ShipmentProgress = {
  readonly shipped: number;
  readonly refused: number;
  /** 打ち切った理由。最後まで送れば null。 */
  readonly abort: { readonly error: unknown } | null;
};

/**
 * 受け取った購入を順に発送済みにする。
 *
 * @remarks
 * **1 件ずつ順に送ります。** 契約の発送が購入 1 件ずつで、まとめて指示する口が無いためです。
 * 並行に送らないのは、途中で拒まれたときにどこまで通ったのかを数えられなくなるためです。
 *
 * 衝突（`CONFLICT`）は数えて先へ進み、それ以外の失敗は打ち切ります
 * （`docs/spec/route/admin/shipments/page.function.md#when-rejected-midway`）。打ち切っても、
 * そこまでに通った件数は返します。使い道は {@link shipPurchasesAction}。
 *
 * @param purchaseCodes - 順に発送する購入コード。
 * @returns 通った件数・拒まれた件数、および打ち切った理由（最後まで送れば null）。
 */
async function shipEach(purchaseCodes: readonly string[]): Promise<ShipmentProgress> {
  let shipped = 0;
  let refused = 0;

  for (const purchaseCode of purchaseCodes) {
    try {
      await shipPurchase(purchaseCode);
      shipped += 1;
    } catch (error) {
      if (findAppError(error)?.kind !== ErrorKind.CONFLICT) {
        return { shipped, refused, abort: { error } };
      }

      refused += 1;
    }
  }

  return { shipped, refused, abort: null };
}

/**
 * 発送を指示する。
 *
 * @remarks
 * 1 件ずつの発送も、組をまとめた発送も、同じ送信で受けます（{@link SHIPMENT_FORM_NAMES}）。
 *
 * 1 件も通らなかったときだけ失敗にします。1 件でも通れば、途中で打ち切ったときも一覧を
 * 取り直させます（`docs/spec/route/admin/shipments/page.function.md#refetch-if-even-one-went-through`）。
 *
 * 主体の断言が要る action なので、この層に置きます（[同層の README](../../README.md)）。
 *
 * @param _previous - 直前の action state（本体では参照しない）。
 * @param formData - 発送する購入の識別子群を積んだ送信内容。
 * @returns 発送結果を表す action state。
 */
export async function shipPurchasesAction(
  _previous: ShipmentState,
  formData: FormData,
): Promise<ShipmentState> {
  try {
    await assertAdmin(ADMIN_SHIPMENT_QUEUE_PATH);
  } catch (error) {
    unstable_rethrow(error);

    return actionStateFromError(error);
  }

  const purchaseCodes = readPurchaseCodes(formData);

  if (purchaseCodes.length === 0) {
    return failedActionState({ formError: SHIPMENT_TARGET_LOST_MESSAGE });
  }

  const { shipped, refused, abort } = await shipEach(purchaseCodes);

  if (shipped > 0) {
    refresh();
  }

  if (abort !== null) {
    if (isUnauthenticated(abort.error)) redirect(loginPath(ADMIN_SHIPMENT_QUEUE_PATH));

    return actionStateFromError(abort.error);
  }

  if (shipped === 0) {
    return failedActionState({ formError: SHIPMENT_CONFLICT_MESSAGE, kind: ErrorKind.CONFLICT });
  }

  return succeededActionState({ shipped, refused });
}

/**
 * 配達を確認する。
 *
 * @remarks
 * **1 件だけ受けます**（{@link DeliveryState}）。
 *
 * 通ったら一覧を取り直させます（`docs/spec/route/admin/shipments/page.function.md#delivery-confirmation`）。
 *
 * 置き場の判断は {@link shipPurchasesAction} と同じです。
 *
 * @param _previous - 直前の action state（本体では参照しない）。
 * @param formData - 配達を確認する購入コードを積んだ送信内容。
 * @returns 配達確認の結果を表す action state。
 */
export async function deliverPurchaseAction(
  _previous: DeliveryState,
  formData: FormData,
): Promise<DeliveryState> {
  try {
    await assertAdmin(ADMIN_SHIPMENT_QUEUE_PATH);
  } catch (error) {
    unstable_rethrow(error);

    return actionStateFromError(error);
  }

  const [purchaseCode] = readPurchaseCodes(formData);

  if (purchaseCode === undefined) {
    return failedActionState({ formError: SHIPMENT_TARGET_LOST_MESSAGE });
  }

  try {
    await deliverPurchase(purchaseCode);
  } catch (error) {
    if (isUnauthenticated(error)) redirect(loginPath(ADMIN_SHIPMENT_QUEUE_PATH));

    if (findAppError(error)?.kind === ErrorKind.CONFLICT) {
      return failedActionState({ formError: DELIVERY_CONFLICT_MESSAGE, kind: ErrorKind.CONFLICT });
    }

    return actionStateFromError(error);
  }

  refresh();

  return succeededActionState({ purchaseCode });
}
