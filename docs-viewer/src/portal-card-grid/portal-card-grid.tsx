import { useCallback } from "react";

import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/design-system/display/card/card";
import { ExternalLinkIcon } from "@/components/icon";

import type { PortalItem } from "../docs-json/docs-json";

/**
 * 項目のパスが Markdown ファイルを指すかを判定する。
 *
 * @param item - 表示する文書一覧の項目。
 * @returns パスが `.md` で終わる場合は `true`。
 */
function isDocument(item: PortalItem): boolean {
  return item.path.endsWith(".md");
}

/**
 * カードの面全体を操作の当たり判定にする class。
 *
 * @remarks
 * 操作要素と当たり判定を分ける理由は [README](../../README.md#choosing-interactive-elements) を参照。
 */
const STRETCHED_TARGET = "after:absolute after:inset-0 after:content-['']";

type PortalCardProps = {
  item: PortalItem;
  onOpenDocument: (item: PortalItem) => void;
};

/** 項目の行き先に応じて、ページ内の文書を開く操作または別タブへのリンクを表示する。 */
function PortalCard({ item, onOpenDocument }: PortalCardProps) {
  const onOpen = useCallback(() => onOpenDocument(item), [item, onOpenDocument]);

  return (
    <Card className="relative h-full transition-colors focus-within:outline-2 focus-within:outline-foreground focus-within:outline-offset-2 hover:bg-accent/50">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {isDocument(item) ? (
            <button
              className={`${STRETCHED_TARGET} text-left focus-visible:outline-none`}
              onClick={onOpen}
              type="button"
            >
              {item.name}
            </button>
          ) : (
            <>
              <a
                className={`${STRETCHED_TARGET} focus-visible:outline-none`}
                href={item.path}
                rel="noopener noreferrer"
                target="_blank"
              >
                {item.name}
              </a>
              <ExternalLinkIcon aria-hidden className="size-4 shrink-0" />
            </>
          )}
        </CardTitle>
        <CardDescription>{item.source ?? item.path}</CardDescription>
      </CardHeader>
    </Card>
  );
}

export type PortalCardGridProps = {
  items: readonly PortalItem[];
  /** Markdown の項目が選ばれたときに呼ばれる。 */
  onOpenDocument: (item: PortalItem) => void;
};

/**
 * 項目をカードとして並べる。
 *
 * @remarks
 * 行き先に応じた操作要素の使い分けは [README](../../README.md#choosing-interactive-elements) を参照。
 */
export function PortalCardGrid({ items, onOpenDocument }: PortalCardGridProps) {
  return (
    <ul className="grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((item) => (
        <li key={`${item.name}-${item.path}`}>
          <PortalCard item={item} onOpenDocument={onOpenDocument} />
        </li>
      ))}
    </ul>
  );
}
