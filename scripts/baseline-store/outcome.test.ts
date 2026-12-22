import { describe, expect, it } from "vitest";

import { composeRetakeOutcome, type RetakeOutcomeInput } from "./outcome";

/** 直接 push で 1 枚だけ撮り直した、いちばん短い結果。 */
const BASE: RetakeOutcomeInput = {
  sha: "54e03c13",
  count: "1",
  ids: "home",
  pointerPrUrl: "",
  screensPending: false,
  screensAbsent: false,
  headRef: "release/v0.6.0",
  stories: "",
  screens: "home",
  images: "screen/desktop/home.png",
  unpaired: "",
  before: "8f48ba61",
  after: "555a067f",
  storeRepository: "owner/baseline-images",
  fullRetake: false,
  reportedStories: "",
  reportedScreens: "",
};

/** 上限を超える枚数を並べる。 */
function manyImages(count: number): string {
  return Array.from({ length: count }, (_, index) => `screen/desktop/s${index}.png`).join(",");
}

describe("composeRetakeOutcome", () => {
  // ----- 正常系 -----
  it("撮り直した枚数と対象を先頭に置く", () => {
    expect(composeRetakeOutcome(BASE)).toMatch(/^🎞️ 基準画像を 1 枚撮り直しました \(54e03c13\)。/);
    expect(composeRetakeOutcome(BASE)).toContain("対象: home");
  });

  it("動いた画像を、前後へのリンクの表で並べる", () => {
    expect(composeRetakeOutcome(BASE)).toContain(
      "| `screen/desktop/home.png` | [前](https://github.com/owner/baseline-images/blob/8f48ba61/screen/desktop/home.png) | [後](https://github.com/owner/baseline-images/blob/555a067f/screen/desktop/home.png) |",
    );
  });

  it("全数撮影では報告済みと巻き込まれた画像を分ける", () => {
    const outcome = composeRetakeOutcome({
      ...BASE,
      fullRetake: true,
      images: "page/light/page-products-list--filter-sheet-open-mobile.png,screen/desktop/home.png",
      reportedStories: "light/page-products-list--filter-sheet-open-mobile",
    });

    expect(outcome).toContain("| 画像 | 区分 | 前 | 後 |");
    expect(outcome).toContain("比較で報告済み 1 枚 / 全数撮影に伴う変更 1 枚");
    expect(outcome).toContain(
      "| `page/light/page-products-list--filter-sheet-open-mobile.png` | 比較で報告済み |",
    );
    expect(outcome).toContain("| `screen/desktop/home.png` | 全数撮影に伴う変更 |");
    expect(outcome).toContain("比較レポートを取得または読み取れなかった種類も後者に含みます");
    expect(outcome.indexOf("`screen/desktop/home.png`")).toBeLessThan(
      outcome.indexOf("`page/light/page-products-list--filter-sheet-open-mobile.png`"),
    );
  });

  it("全数撮影で E2E が報告した画面も報告済みに分類する", () => {
    const outcome = composeRetakeOutcome({
      ...BASE,
      fullRetake: true,
      reportedScreens: "desktop/home",
    });

    expect(outcome).toContain("| `screen/desktop/home.png` | 比較で報告済み |");
  });

  it("同じ画面でも報告されていない帯は巻き込みとして扱う", () => {
    const outcome = composeRetakeOutcome({
      ...BASE,
      fullRetake: true,
      images: "screen/desktop/home.png,screen/mobile/home.png",
      reportedScreens: "desktop/home",
    });

    expect(outcome).toContain("| `screen/desktop/home.png` | 比較で報告済み |");
    expect(outcome).toContain("| `screen/mobile/home.png` | 全数撮影に伴う変更 |");
  });

  it("同じ story でも報告されていないテーマは巻き込みとして扱う", () => {
    const outcome = composeRetakeOutcome({
      ...BASE,
      fullRetake: true,
      images: "page/light/example--open.png,page/dark/example--open.png",
      reportedStories: "light/example--open",
    });

    expect(outcome).toContain("| `page/light/example--open.png` | 比較で報告済み |");
    expect(outcome).toContain("| `page/dark/example--open.png` | 全数撮影に伴う変更 |");
  });

  it("表を省略するときも報告外の画像を先に見せる", () => {
    const reported = Array.from({ length: 20 }, (_, index) => `s${index}`);
    const images = [
      ...reported.map((name) => `screen/desktop/${name}.png`),
      "screen/mobile/unreported.png",
    ];
    const outcome = composeRetakeOutcome({
      ...BASE,
      fullRetake: true,
      images: images.join(","),
      reportedScreens: reported.map((name) => `desktop/${name}`).join(","),
    });

    expect(outcome).toContain("| `screen/mobile/unreported.png` | 全数撮影に伴う変更 |");
    expect(outcome).toContain("動いた 21 枚のうち 20 枚だけを並べています");
    expect(outcome).not.toContain("| `screen/desktop/s19.png` |");
  });

  it("前が無い画像は、リンクではなくそのことを書く", () => {
    expect(composeRetakeOutcome({ ...BASE, unpaired: "screen/desktop/home.png" })).toContain(
      "| `screen/desktop/home.png` | 前が無い |",
    );
  });

  it("上限を超えたら、切ったことと動いた総数を書く", () => {
    const outcome = composeRetakeOutcome({ ...BASE, images: manyImages(25) });

    expect(outcome).toContain("動いた 25 枚のうち 20 枚だけを並べています。");
    expect(outcome).toContain("s19.png");
    expect(outcome).not.toContain("s20.png");
  });

  it("上限ちょうどなら、切ったことを書かず、末尾の 1 枚まで並べる", () => {
    const outcome = composeRetakeOutcome({ ...BASE, images: manyImages(20) });

    expect(outcome).not.toContain("枚だけを並べています");
    // 末尾を見る。切る位置が縮んでも、切ったことを書く文面は上限の宣言から作られるので、
    // 文面だけを見ていると縮んだことに気付けない。
    expect(outcome).toContain("s19.png");
  });

  it("動いた種類のぶんだけ、手元で開くコマンドを並べる", () => {
    const outcome = composeRetakeOutcome({ ...BASE, stories: "overlay-command--default" });

    expect(outcome).toContain(
      "make vrt-review BRANCH='release/v0.6.0' VRT_ONLY='overlay-command--default'",
    );
    expect(outcome).toContain("make e2e-review BRANCH='release/v0.6.0' E2E_ONLY='home'");
  });

  it("直接 push した場合は、承認の付け先をその場に指す", () => {
    const outcome = composeRetakeOutcome(BASE);

    expect(outcome).toContain("`baseline-approve` ラベルを付けてください。");
    expect(outcome).not.toContain("**上のポインタ PR に**");
  });

  it("画面だけを撮り直したなら、story を開く入口は出さない", () => {
    const outcome = composeRetakeOutcome(BASE);

    expect(outcome).toContain("e2e-review");
    expect(outcome).not.toContain("vrt-review");
  });

  it("story だけを撮り直したなら、画面を開く入口は出さない", () => {
    const outcome = composeRetakeOutcome({
      ...BASE,
      stories: "overlay-command--default",
      screens: "",
    });

    expect(outcome).toContain("vrt-review");
    expect(outcome).not.toContain("e2e-review");
  });

  it("ポインタを PR で入れる場合は、その PR を承認先として指す", () => {
    const outcome = composeRetakeOutcome({ ...BASE, pointerPrUrl: "https://example.test/pull/1" });

    expect(outcome).toContain("**ポインタは PR で入れます**: https://example.test/pull/1");
    expect(outcome).toContain("**上のポインタ PR に**");
  });

  it("画面の判定が届いていなければ、撮っていないことを書く", () => {
    expect(composeRetakeOutcome({ ...BASE, screensPending: true })).toContain(
      "画面は E2E がまだ判定していないため撮り直していません。",
    );
  });

  it("E2E が走っていなければ、画面が古いまま残ることと次の一手を書く", () => {
    const outcome = composeRetakeOutcome({ ...BASE, screensAbsent: true });

    expect(outcome).toContain(
      "この commit で E2E が走っていないため、画面の基準は撮り直していません",
    );
    expect(outcome).toContain("`baseline-retake` ラベルを付けてから E2E を再実行");
    expect(outcome).toContain("merge 後の全数で落ちます");
  });

  it("E2E が走っていれば、走っていないときの断りを出さない", () => {
    expect(composeRetakeOutcome(BASE)).not.toContain("E2E が走っていないため");
  });

  it("動いた画像が無ければ、表を出さない", () => {
    expect(composeRetakeOutcome({ ...BASE, images: "" })).not.toContain("### 動いた画像");
  });

  // ----- 異常系 -----
  it("画像の位置が文字集合を外れていれば、表ごと出さない", () => {
    expect(composeRetakeOutcome({ ...BASE, images: "screen/`id`.png" })).not.toContain(
      "### 動いた画像",
    );
  });

  it("前がない画像の位置が文字集合を外れていれば、表ごと出さない", () => {
    expect(composeRetakeOutcome({ ...BASE, unpaired: "screen/`id`.png" })).not.toContain(
      "### 動いた画像",
    );
  });

  it("対象の名前が文字集合を外れていれば、その行を出さない", () => {
    expect(composeRetakeOutcome({ ...BASE, ids: "home;id" })).not.toContain("対象:");
  });

  it("どちらの種類も撮っていなければ、手元で開く節を出さない", () => {
    expect(composeRetakeOutcome({ ...BASE, screens: "", stories: "" })).not.toContain(
      "### 手元で見る",
    );
  });

  it("ブランチ名が文字集合を外れていれば、手元で開く節を出さない", () => {
    expect(composeRetakeOutcome({ ...BASE, headRef: "feat/$(id)" })).not.toContain(
      "### 手元で見る",
    );
  });
});
