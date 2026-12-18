import { RepositoryLinks } from "../repository-links/repository-links";

/**
 * 利用者向け画面のフッター。
 *
 * @see Storybook `Features/SiteInfo/SiteFooter`
 */
export function SiteFooter() {
  return (
    <div className="flex flex-col gap-3">
      <p>Next.js / React のプレゼンテーション層 boilerplate です。</p>
      <RepositoryLinks />
    </div>
  );
}
