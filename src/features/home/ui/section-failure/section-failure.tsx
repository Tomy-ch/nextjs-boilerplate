import { Alert, AlertDescription, AlertTitle } from "@/components/design-system/status/alert/alert";
import { withPartSpan } from "@/observability/render-span";

/** `SectionFailure` の props。 */
export type SectionFailureProps = {
  /** 出せなかった節の名前。 */
  label: string;
  /** 分類から引いた文言。 */
  message: string;
};

/**
 * 1 つの節だけが取得に失敗したときの表示。
 *
 * @remarks
 * 再読み込みの操作は置きません（[README](../../README.md#operations)）。
 */
export const SectionFailure = withPartSpan(
  "features/home/ui/section-failure/section-failure",
  ({ label, message }: SectionFailureProps) => {
    return (
      <Alert variant="warning">
        <AlertTitle>{label}を表示できませんでした</AlertTitle>
        <AlertDescription>
          <p>{message}</p>
        </AlertDescription>
      </Alert>
    );
  },
);
