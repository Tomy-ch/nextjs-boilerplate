import Link from "next/link";

import { Card } from "@/components/design-system/display/card/card";
import { MediaImage } from "@/components/design-system/display/media-image/media-image";
import {
  MEDIA_IMAGE_ASPECT_RATIO,
  type MediaImagePriority,
} from "@/components/design-system/display/media-image/media-image.definition";
import { NO_IMAGE_URL } from "@/model/media";
import { formatDecimalMoney } from "@/model/money";
import type { ProductListItem } from "@/model/product/product";
import { withPartSpan } from "@/observability/render-span";

/** `ProductTeaser` の props。 */
export type ProductTeaserProps = {
  /** 表示する商品。 */
  item: ProductListItem;
  /** 画像の読み込み優先度。折り返し前に見える位置なら `preload` を渡す。 */
  imagePriority?: MediaImagePriority;
};

/**
 * トップに並べる商品 1 件。
 *
 * @remarks
 * 一覧のカードと別の部品にしてあります。一覧のカードは分類・状態・在庫とカートへ入れる操作を
 * 持ちますが、それは探している人が候補を絞るために要る情報です。トップに並ぶのは絞り込みの
 * 結果ではないため、同じ密度で並べると、まだ何も探していない人に判断材料だけが積まれます。
 *
 * カード全体を 1 つの link で包むため、内側に操作（ボタンなど）を足さないでください。
 */
export const ProductTeaser = withPartSpan(
  "features/home/ui/product-teaser/product-teaser",
  ({ item, imagePriority }: ProductTeaserProps) => {
    return (
      <Card className="h-full gap-0 overflow-hidden py-0 transition-colors hover:bg-muted/50">
        <Link
          className="flex h-full flex-col rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-active focus-visible:shadow-glow-primary"
          href={`/products/${item.id}`}
        >
          <MediaImage
            alt={item.name}
            aspectRatio={MEDIA_IMAGE_ASPECT_RATIO.SQUARE}
            fallbackAlt="画像なし"
            fallbackSrc={NO_IMAGE_URL}
            priority={imagePriority}
            sizes="(min-width: 1024px) 240px, 45vw"
            src={item.imageUrl}
          />
          <div className="flex flex-1 flex-col gap-1 p-3">
            <p className="line-clamp-2 text-sm font-emphasis break-words">{item.name}</p>
            <p className="mt-auto font-emphasis">{formatDecimalMoney(item.price)}</p>
          </div>
        </Link>
      </Card>
    );
  },
);
