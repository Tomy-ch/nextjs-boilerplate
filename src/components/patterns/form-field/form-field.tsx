import type { ReactNode } from "react";

import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "../../design-system/form/field/field";
import { toDescriptionId, toErrorId } from "../../design-system/form/field/field.definition";
import { RequirementBadge } from "../../design-system/form/requirement-badge/requirement-badge";
import { type FieldControlAttributes, fieldControlAttributes } from "./field-attributes";

/** {@link FormField} の props。 */
export type FormFieldProps = {
  /**
   * 入力欄を組み立てる。渡される属性をそのまま入力欄へ広げる。
   *
   * @remarks
   * 渡される属性は入力欄へそのまま広げる。
   */
  children: (control: FieldControlAttributes) => ReactNode;
  /** 入力欄の `id`。label の `htmlFor` が指し、誤りと補足の `id` もここから導く。 */
  controlId: string;
  /** 項目の名前。 */
  label: string;
  /** 誤りの文言。無ければ誤りは描画しない。 */
  message?: string;
  /**
   * 入力の補足。誤りとは別に常時出す。
   *
   * @remarks
   * 入力欄の `aria-describedby` が指せるよう `id` を付けて描画する。指す側は children へ渡す属性に
   * 含まれるので、呼び出し元は補足を二度渡さない。
   */
  description?: string;
  /** 空欄を受け付けない項目か。 */
  required: boolean;
};

/**
 * 項目名・入力欄・補足・誤りを 1 つの組にまとめる外枠。
 *
 * @remarks
 * 入力欄そのものは受け取らず、children として差し込む。`id` は生成せず、呼び出し元が
 * `useId()` などで渡す。入力欄の `aria-*` は children へ渡すので、呼び出し元はそのまま広げる。
 * 検証も必須かどうかの判定も持たず、どちらも呼び出し元が渡す。
 *
 * @example
 * ```tsx
 * <FormField controlId={id} label="姓" message={error} required>
 *   {(control) => <Input {...control} {...register("lastName")} />}
 * </FormField>
 * ```
 *
 * @see Storybook `Form/FormField`
 */
export function FormField({
  children,
  controlId,
  description,
  label,
  message,
  required,
}: FormFieldProps) {
  const errorId = toErrorId(controlId);

  return (
    <Field data-invalid={message !== undefined}>
      <div className="flex items-center gap-2">
        <RequirementBadge required={required} />
        <FieldLabel htmlFor={controlId}>{label}</FieldLabel>
      </div>
      {children(fieldControlAttributes({ controlId, description, errorId, message, required }))}
      {description === undefined ? null : (
        <FieldDescription id={toDescriptionId(controlId)}>{description}</FieldDescription>
      )}
      {message === undefined ? null : <FieldError id={errorId}>{message}</FieldError>}
    </Field>
  );
}
