import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/design-system/display/card/card";
import { withPartSpan } from "@/observability/render-span";
import type { Repository } from "../../repositories";
import { REPOSITORIES } from "../../repositories";
import { RepositorySupplement } from "../repository-supplement/repository-supplement";

/**
 * リポジトリ 1 件のカード。
 *
 * @remarks
 * カード全体への導線は、リポジトリ名の link を疑似要素で広げて作ります。link で包まない理由と
 * 重なりの扱いは[仕様書](../../../../../docs/spec/route/site-info/about/page.screen.md#repository-cards)です。
 * 補足を開く操作は link より後ろに置いてください。
 */
function RepositoryCard({ repository }: { readonly repository: Repository }) {
  return (
    <Card className="relative flex h-full flex-col">
      <CardHeader>
        <CardTitle className="font-mono text-base">
          <a
            className="rounded-xs after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-active focus-visible:shadow-glow-primary"
            href={repository.url}
            rel="noreferrer"
            target="_blank"
          >
            {repository.name}
          </a>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-1">
        <p>{repository.description}</p>
      </CardContent>
      <CardFooter>
        <div className="relative">
          <RepositorySupplement repository={repository} />
        </div>
      </CardFooter>
    </Card>
  );
}

/**
 * このサイトを構成しているリポジトリの説明。
 *
 * @see Storybook `Features/SiteInfo/RepositoryCards`
 */
export const RepositoryCards = withPartSpan(
  "features/site-info/ui/repository-cards/repository-cards",
  () => {
    return (
      <div className="grid gap-4 md:grid-cols-2">
        {REPOSITORIES.map((repository) => (
          <RepositoryCard key={repository.name} repository={repository} />
        ))}
      </div>
    );
  },
);
