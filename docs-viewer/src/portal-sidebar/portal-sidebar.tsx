import { useId } from "react";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/design-system/container/accordion/accordion";
import { ExternalLinkIcon } from "@/components/icon";

import type { PortalGroup, PortalReferenceLink } from "../docs-json/docs-json";
import { formatHashRoute } from "../hash-route/hash-route";

export type PortalSidebarProps = {
  groups: readonly PortalGroup[];
  /** 本文側が表示している group。開いた状態で描画する。 */
  activeGroupSlug: string | null;
  referenceLinks: readonly PortalReferenceLink[];
};

/**
 * group と section への導線を並べる。
 *
 * @remarks
 * group 見出し（`AccordionTrigger`）の中へ link を置きません。操作要素の入れ子になり keyboard の
 * 到達順が壊れます。排他にするための client island も足しません。理由は
 * [README](../../README.md#choosing-interactive-elements) が持ちます。
 */
export function PortalSidebar({ activeGroupSlug, groups, referenceLinks }: PortalSidebarProps) {
  const referenceHeadingId = useId();

  return (
    <nav aria-label="Documentation" className="flex flex-col gap-6">
      <Accordion>
        {groups.map((group) => (
          <AccordionItem key={group.slug} open={group.slug === activeGroupSlug}>
            <AccordionTrigger>{group.title}</AccordionTrigger>
            <AccordionContent>
              <ul className="flex list-none flex-col gap-1 p-0">
                {group.sections.map((section) => (
                  <li key={section.slug}>
                    <a
                      className="block rounded-md px-2 py-1 text-muted-foreground text-sm hover:bg-accent hover:text-accent-foreground"
                      href={formatHashRoute(group.slug, section.slug)}
                    >
                      {section.title}
                    </a>
                  </li>
                ))}
              </ul>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>

      {referenceLinks.length === 0 ? null : (
        <section aria-labelledby={referenceHeadingId} className="flex flex-col gap-2">
          <h2
            className="px-2 font-medium text-muted-foreground text-xs uppercase"
            id={referenceHeadingId}
          >
            Reference
          </h2>
          <ul className="flex list-none flex-col gap-1 p-0">
            {referenceLinks.map((link) => (
              <li key={link.sectionId}>
                <a
                  className="flex items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-accent hover:text-accent-foreground"
                  href={link.path}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  {link.title}
                  <ExternalLinkIcon aria-hidden className="size-3.5 shrink-0" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </nav>
  );
}
