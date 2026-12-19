import type { Preview } from "@storybook/nextjs-vite";
// sample:replace-begin
import { resetAllMocks, sb } from "storybook/test";
// sample:replace-with
// = import { resetAllMocks } from "storybook/test";
// sample:replace-end

import { FONT_VARIABLES } from "@/app/fonts";
import { ToastProvider } from "@/components/shell/toaster/toaster";
import { attributeValue, writeAttribute } from "./lib/global-attribute";
import { StoryErrorBoundary } from "./lib/story-error-boundary";
import { startMockWorker } from "./msw/worker";

import "../src/app/globals.css";
import "./preview.css";

// sample:begin
// Server Action を持つモジュールを、隣の `__mocks__` へ差し替える。
//
// パスは拡張子まで書く。省くと解決に失敗し、宣言はしているのに 1 件も登録されないまま進む。
sb.mock(import("../src/features/account/actions.ts"));
sb.mock(import("../src/features/cart/actions.ts"));
sb.mock(import("../src/features/cart/facade/add-to-cart/add-to-cart.ts"));
sb.mock(import("../src/features/checkout/actions.ts"));
sb.mock(import("../src/features/coupons/actions.ts"));
sb.mock(import("../src/features/inquiry/actions.ts"));
sb.mock(import("../src/features/purchases/actions.ts"));
// sample:end

// 書体の変数は実アプリの `<html>` と同じ位置へ載せ、系統をまたいで全部配る（.storybook/README.md）。
document.documentElement.classList.add(...FONT_VARIABLES.split(" "));

const SYSTEM_THEME = "system";
const DEFAULT_SURFACE = "user";

const preview: Preview = {
  // 同一オリジンの `/api/*` は [msw](msw/handlers.ts) が答える。story 側で `fetch` は差し替えない。
  loaders: [
    async () => {
      await startMockWorker();
    },
  ],
  // story が置いた戻り値を次の story へ持ち越さない（mock はモジュール共有）。
  beforeEach: () => {
    resetAllMocks();
  },
  globalTypes: {
    theme: {
      description: "配色テーマ",
      toolbar: {
        title: "Theme",
        icon: "contrast",
        items: [
          { value: SYSTEM_THEME, title: "OS の設定に従う" },
          { value: "light", title: "Light" },
          { value: "dark", title: "Dark" },
        ],
        dynamicTitle: true,
      },
    },
    surface: {
      description: "系統",
      toolbar: {
        title: "Surface",
        icon: "component",
        items: [
          { value: DEFAULT_SURFACE, title: "利用者" },
          { value: "admin", title: "管理" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: {
    theme: SYSTEM_THEME,
    surface: DEFAULT_SURFACE,
  },
  decorators: [
    // 属性は Portal の出口を含む位置へ置く。story の木を包む要素には置かない（`tokens/README.md`）。
    (Story, context) => {
      writeAttribute(
        document.documentElement,
        "data-theme",
        attributeValue(context.globals.theme, SYSTEM_THEME),
      );
      writeAttribute(
        document.body,
        "data-surface",
        attributeValue(context.globals.surface, DEFAULT_SURFACE),
      );

      return Story(context);
    },
    // 実アプリが横断 Provider を layout shell へ mount するのと同じ位置に、全 story 共通で置く。
    (Story) => <ToastProvider>{Story()}</ToastProvider>,
    // 例外は `StoryErrorBoundary` が受け止める（理由は同 component の doc コメント）。
    // story ごとに作り直すため key を与える。
    (Story, context) => <StoryErrorBoundary key={context.id}>{Story()}</StoryErrorBoundary>,
  ],
  parameters: {
    a11y: {
      test: "error",
    },
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    nextjs: {
      // このリポジトリは App Router のみを使う。useRouter などの navigation hook は
      // App Router の context が無いと throw するため、既定で有効にする。
      appDirectory: true,
    },
    options: {
      storySort: {
        // 並び順の根拠は `src/components/README.md#storybook-display-conventions`
        method: "alphabetical",
        // 画面 → 画面固有の部品 → token の目録 → アイコンの目録 → 部品の目録。以降は名前順
        order: ["Page", "Features", "Tokens", "Icons", "*"],
      },
    },
  },
  // 説明は Docs ページにしか出ない（`src/components/README.md`）
  tags: ["autodocs"],
};

export default preview;
