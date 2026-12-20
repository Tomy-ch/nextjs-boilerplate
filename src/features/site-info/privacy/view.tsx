import { Alert, AlertDescription, AlertTitle } from "@/components/design-system/status/alert/alert";
import { AlertTriangleIcon } from "@/components/icon";
import { withScreenSpan } from "@/observability/render-span";

/** 入力した情報がどこへ行くかの説明。 */
export const PrivacyView = withScreenSpan("features/site-info/privacy/view", () => {
  return (
    <div className="flex max-w-3xl flex-col gap-8 text-sm leading-relaxed">
      <Alert variant="destructive">
        <AlertTriangleIcon />
        <AlertTitle>本物の個人情報を入力しないでください</AlertTitle>
        <AlertDescription>
          <p>
            公開サンプルでは、入力した情報がサンプル用のバックエンドへ送られ、保存されることがあります。
            氏名・住所・電話番号・メールアドレスには、
            <strong>必ず偽名や実在しない値を入れてください。</strong>
          </p>
        </AlertDescription>
      </Alert>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-emphasis">入力した情報がどこに残るか</h2>
        <p>
          このサイトをどう起動しているかで、保存先が変わります。自分がどれに当たるかを確かめて
          ください。
        </p>

        <h3 className="mt-2 font-emphasis">1. 自分で clone して Go 側と繋いでいる場合</h3>
        <p>
          入力した情報は、設定したバックエンドへ送られます。バックエンドも手元で動かしている場合は、
          そのバックエンドが使うデータベースが保存先です。
        </p>

        <h3 className="mt-2 font-emphasis">2. 自分で clone してモックのまま動かしている場合</h3>
        <p>
          モックはその場で応答を組み立てます。入力フォームのデータを保存するためのデータベースは
          モックにはありません。
        </p>

        <h3 className="mt-2 font-emphasis">3. 公開されているサンプルサイトを見ている場合</h3>
        <p>
          入力した情報はサンプル用のバックエンドに送られ、デモ用のデータベースに保存されることが
          あります。実在する個人の情報は入力しないでください。
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-emphasis">追跡と第三者提供</h2>
        <p>
          Google タグマネージャーが有効な環境では、任意の計測に同意すると計測用の識別子を Google
          へ渡します。初期設定ではタグマネージャーを読み込みません。
        </p>
      </section>
    </div>
  );
});
