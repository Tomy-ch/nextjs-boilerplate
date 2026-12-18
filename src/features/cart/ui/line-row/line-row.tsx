import Link from "next/link";

import { cn } from "@/components/cn";
import { MediaImage } from "@/components/design-system/display/media-image/media-image";
import { MEDIA_IMAGE_ASPECT_RATIO } from "@/components/design-system/display/media-image/media-image.definition";
import type { CartLine } from "@/model/cart/cart";
import { hasBlockingIssue } from "@/model/cart/issue-notice";
import { NO_IMAGE_URL } from "@/model/media";
import { formatDecimalMoney } from "@/model/money";
import { withPartSpan } from "@/observability/render-span";
import { CartLineIssues } from "../../facade/line-issues/line-issues";
import { CartMatchStockButton } from "../match-stock-button/match-stock-button";
import { CartQuantityStepper } from "../quantity-stepper/quantity-stepper";
import { CartRemoveButton } from "../remove-button/remove-button";

/** `CartLineRow` の props。 */
export type CartLineRowProps = {
  /** 表示する明細。 */
  line: CartLine;
};

/** 商品を引けなかった明細に出す名前。 */
const UNKNOWN_NAME = "取得できない商品";

/** 事情の立った明細に添える、この画面での帰結。 */
const SUBTOTAL_NOTE = "小計には含めていません。";

/**
 * カートの明細 1 行。
 *
 * @remarks
 * 脇の領域と全画面の両方が使います。幅の違いは折り返しとコンテナクエリで吸収し、器ごとに別の行を
 * 持ちません。表示の約束は [spec](../../../../../docs/spec/route/shop/cart/page.screen.md#how-conditions-are-shown) が持ちます。
 *
 * @see Storybook `Features/Cart/LineRow`
 */
export const CartLineRow = withPartSpan(
  "features/cart/ui/line-row/line-row",
  ({ line }: CartLineRowProps) => {
    const blocked = hasBlockingIssue(line);
    const label = line.name ?? UNKNOWN_NAME;

    return (
      <li className="@container/line flex flex-wrap items-start gap-x-4 gap-y-2 py-4">
        <MediaImage
          alt=""
          aspectRatio={MEDIA_IMAGE_ASPECT_RATIO.SQUARE}
          className={cn("w-12 shrink-0 rounded-md @sm/line:w-16", blocked && "opacity-60")}
          fallbackSrc={NO_IMAGE_URL}
          sizes="4rem"
          src={line.imageUrl}
        />
        <div className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
          {line.name === null ? (
            <p className="font-emphasis text-muted-foreground text-sm">{UNKNOWN_NAME}</p>
          ) : (
            <Link
              className={cn(
                "line-clamp-2 font-emphasis text-sm hover:underline",
                blocked && "text-muted-foreground",
              )}
              href={`/products/${line.productId}`}
            >
              {line.name}
            </Link>
          )}
          {line.unitPrice === null ? null : (
            <p className={cn("text-sm", blocked ? "text-muted-foreground" : undefined)}>
              {`${formatDecimalMoney(line.unitPrice)} / 個`}
            </p>
          )}
          <CartLineIssues
            availableQuantity={line.availableQuantity}
            issues={line.issues}
            note={SUBTOTAL_NOTE}
          />
          {line.availableQuantity === null || line.availableQuantity <= 0 ? null : (
            <CartMatchStockButton
              availableQuantity={line.availableQuantity}
              label={label}
              productId={line.productId}
            />
          )}
        </div>
        <div className="flex items-start gap-1">
          <CartQuantityStepper
            label={label}
            max={line.availableQuantity ?? undefined}
            productId={line.productId}
            quantity={line.quantity}
          />
          <CartRemoveButton label={label} productId={line.productId} quantity={line.quantity} />
        </div>
      </li>
    );
  },
);
