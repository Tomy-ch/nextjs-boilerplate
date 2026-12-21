import { useEffect, useId, useRef, useState } from "react";

/** {@link MermaidDiagram} が受け取る props です。 */
export type MermaidDiagramProps = {
  /** mermaid のコードフェンスの原文。 */
  source: string;
};

/**
 * mermaid の原文を図として描きます。
 *
 * @remarks
 * mermaid は browser を必要とします。図の実寸をテキストの計測から決めるため、DOM を模した環境では
 * 描けません（`mermaid.parse` は通っても `mermaid.render` は落ちます）。
 *
 * 図を描画するときに Mermaid を読み込み、portal の初期表示に図のライブラリを含めずに済む構成にします。
 *
 * サニタイズ済みの Markdown ツリーからコードブロックの文字列を受け取り、Mermaid の
 * `securityLevel: "strict"` で図にします。
 *
 * 配色は面に合わせます。
 *
 * CI の `mermaid-lint` が構文を検証します。ブラウザーでの描画に失敗したときは原文を表示します。
 */
export function MermaidDiagram({ source }: MermaidDiagramProps) {
  const container = useRef<HTMLDivElement>(null);
  const [rendered, setRendered] = useState(false);
  const id = useId();

  useEffect(() => {
    const node = container.current;

    /* istanbul ignore next -- 器は同じ描画で必ず置かれるため、TS の絞り込みのためだけの分岐。 */
    if (node === null) return;

    let alive = true;

    void import("mermaid")
      .then(async ({ default: mermaid }) => {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          // 面の配色に合わせる。portal は切替を持たず OS の設定に従うので、同じ問い合わせを見る。
          theme: window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "default",
        });

        await mermaid.run({ nodes: [node], suppressErrors: true });
      })
      .then(() => {
        if (alive) {
          setRendered(true);
        }
      })
      .catch(() => undefined);

    return () => {
      alive = false;
    };
  }, []);

  return (
    <div
      className={
        rendered
          ? "my-4 flex justify-center overflow-x-auto"
          : "my-4 overflow-x-auto whitespace-pre-wrap font-mono text-muted-foreground text-xs"
      }
      data-slot="mermaid-diagram"
      data-state={rendered ? "rendered" : "source"}
      id={`mermaid-${id.replaceAll(":", "")}`}
      ref={container}
    >
      {source}
    </div>
  );
}
