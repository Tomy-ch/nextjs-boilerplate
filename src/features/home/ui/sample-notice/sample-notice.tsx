import Link from "next/link";

import { Button } from "@/components/design-system/action/button/button";
import {
  BUTTON_SIZE,
  BUTTON_VARIANT,
} from "@/components/design-system/action/button/button.definition";
import { Alert, AlertDescription, AlertTitle } from "@/components/design-system/status/alert/alert";
import { AlertTriangleIcon } from "@/components/icon";
import { TERMS_PATH } from "@/features/site-info/facade/paths/paths";
import { withPartSpan } from "@/observability/render-span";

/**
 * このサイトがサンプルであることの断り書き。
 *
 * @remarks
 * 内容と置く位置は[仕様書](../../../../../docs/spec/route/shop/page.screen.md#caveats)のとおりです。
 * 閉じる操作は置きません。閉じられる断り書きは、閉じた利用者に対しては無いのと同じです。
 */
export const SampleNotice = withPartSpan("features/home/ui/sample-notice/sample-notice", () => {
  return (
    <Alert variant="warning">
      <AlertTriangleIcon />
      <AlertTitle>サンプルサイトです</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        <p>
          掲載している商品や企業は実在せず、購入・決済も機能しません。
          <strong>このサイトを閲覧する場合、利用規約に同意したものとみなします。</strong>
        </p>
        <Button asChild size={BUTTON_SIZE.SMALL} variant={BUTTON_VARIANT.OUTLINE}>
          <Link href={TERMS_PATH}>利用規約</Link>
        </Button>
      </AlertDescription>
    </Alert>
  );
});
