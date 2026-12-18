"use client";

import { useId } from "react";

import { Button } from "@/components/design-system/action/button/button";
import {
  BUTTON_SIZE,
  BUTTON_VARIANT,
} from "@/components/design-system/action/button/button.definition";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/design-system/overlay/popover/popover";

import type { Repository } from "../../repositories";

const LABEL = "リポジトリの補足";

/**
 * リポジトリの目的とできることを補足する面。
 *
 * @remarks
 * 載せる内容と、dialog にしない理由は[仕様書](../../../../../docs/spec/route/site-info/about/page.screen.md#repository-cards)です。
 * 面の中に導線を置きません。同じ行き先が 2 か所になると、どちらが正しい入口かが読み取れないためです。
 *
 * @see Storybook `Features/SiteInfo/RepositorySupplement`
 */
export function RepositorySupplement({ repository }: { readonly repository: Repository }) {
  const titleId = useId();

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size={BUTTON_SIZE.SMALL} variant={BUTTON_VARIANT.OUTLINE}>
          {LABEL}
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-labelledby={titleId} className="w-80 text-sm leading-relaxed">
        <PopoverHeader>
          <PopoverTitle className="font-mono" id={titleId}>
            {repository.name}
          </PopoverTitle>
        </PopoverHeader>
        <div className="flex flex-col gap-3">
          <p>{repository.purpose}</p>
          <ul className="flex list-disc flex-col gap-2 ps-5">
            {repository.capabilities.map((capability) => (
              <li key={capability}>{capability}</li>
            ))}
          </ul>
        </div>
      </PopoverContent>
    </Popover>
  );
}
