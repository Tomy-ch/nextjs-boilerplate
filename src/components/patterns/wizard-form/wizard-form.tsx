"use client";

import type { ReactNode } from "react";
import { Fragment, useCallback, useEffect, useId, useRef, useState } from "react";

import { cn } from "@/components/cn";
import { Button } from "@/components/design-system/action/button/button";
import { BUTTON_VARIANT } from "@/components/design-system/action/button/button.definition";
import { ListItemContent, ListItemTitle } from "@/components/design-system/display/list/list";
import { Stepper, StepperItem } from "@/components/design-system/display/stepper/stepper";
import {
  STEPPER_ORIENTATION,
  STEPPER_STATE,
} from "@/components/design-system/display/stepper/stepper.definition";
import { useLatched } from "@/components/use-latched";

/** 入力の段階 1 つ。 */
export type WizardStep = {
  /** 段階を識別する値。 */
  id: string;
  /** 進捗と見出しに出す段階の名前。 */
  title: string;
  /** この段階で入力する内容。 */
  content: ReactNode;
  /** この段階を終えられないか。次へ進む操作を押せなくする。 */
  blocked?: boolean;
  /**
   * この段階から次へ進む操作の文言。
   *
   * @remarks
   * 省略すると全体の既定を使います。行き先が「次の段階」以上のことを意味する段階でだけ与えます
   * （最後の 1 つ手前が確認へ進む、など）。
   */
  nextLabel?: string;
};

/** 段階の並び。1 件以上を要求する。 */
export type WizardSteps = readonly [WizardStep, ...WizardStep[]];

/** 到達済みの段階へ移る操作。 */
function WizardStepLink({
  disabled,
  index,
  onSelect,
  title,
}: {
  disabled: boolean;
  index: number;
  onSelect: (index: number) => void;
  title: string;
}) {
  const select = useCallback(() => onSelect(index), [index, onSelect]);

  return (
    <button
      className="cursor-pointer underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:no-underline disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
      disabled={disabled}
      onClick={select}
      type="button"
    >
      {title}
    </button>
  );
}

/** 先頭の段に居て、まだ先へは到達していない進捗。 */
const START = { currentIndex: 0, furthestIndex: 0 };

/** {@link WizardForm} の props。 */
export type WizardFormProps = {
  /** この入力全体のアクセシブルな名前。 */
  label: string;
  /** 段階の定義。並び順がそのまま進む順になる。 */
  steps: WizardSteps;
  /** 最後の段階で「次へ」の代わりに置く操作。送信は呼び出し元が持つ。 */
  submit: ReactNode;
  /**
   * 前の段階へ戻る操作の文言。
   *
   * @defaultValue "戻る"
   */
  previousLabel?: string;
  /**
   * 次の段階へ進む操作の文言。
   *
   * @defaultValue "次へ"
   */
  nextLabel?: string;
  /**
   * 今の段階から離れられなくするか。
   *
   * @remarks
   * 送った内容を変えさせてはならないあいだ（結果が定まらない送信のあと）に使う。前の段階へも、
   * 進捗からも動けなくなる。理由を示すのは呼び出し元の役目。
   *
   * @defaultValue false
   */
  locked?: boolean;
  /** 外枠の class。 */
  className?: string;
};

/**
 * 複数段階に分けた入力の枠を提供する client island。
 *
 * @remarks
 * 持つのは**今どの段階に居るかと、その行き来だけ**である。各段階の field、検証規則、送信、途中
 * 保存はいずれも呼び出し元が持つ。進めてよいかは `blocked` として渡す。
 *
 * **まだ到達していない段階は組み立てず、到達した段階は DOM へ残して現在以外を `hidden` で隠す**
 * （理由は `StepPanel`）。
 *
 * 一度でも到達した段階へは進捗から直接行ける。今の段階を終えられない（`blocked`）あいだは先へ
 * 行けず、`locked` のあいだはどちらへも動けない。前へ戻る側は `blocked` では止めない。
 *
 * 段階が変わったら、その段階の領域へ focus を移す（最初の表示では移さない）。進捗の表示は
 * `Stepper` を横に並べて合成する。
 *
 * @example
 * ```tsx
 * <WizardForm
 *   label="利用申請"
 *   steps={[
 *     { id: "applicant", title: "申請者", content: <ApplicantFields /> },
 *     { id: "confirm", title: "確認", content: <Confirmation /> },
 *   ]}
 *   submit={<Button type="submit">申請する</Button>}
 * />
 * ```
 *
 * @see Storybook `Form/WizardForm`
 */
export function WizardForm({
  label,
  steps,
  submit,
  previousLabel = "戻る",
  nextLabel = "次へ",
  locked = false,
  className,
}: WizardFormProps) {
  // 現在地と最も先まで進んだ位置を 1 つの状態で持つ。別々に持って片方の更新関数の中でもう片方を
  // 更新すると、更新関数が再実行されたときに副作用も繰り返され、進んでいない段まで到達済みに
  // なる。更新関数は状態から次の状態を返すだけにする。
  const [progress, setProgress] = useState(START);
  // 段が減って現在地が並びの外へ出たら、先頭から始め直す。到達済みも捨てる —— 到達は位置で
  // 数えており、並びが変わった後の位置については、その段を通ったと言えない。
  //
  // state を戻すのは描画中に行う。effect にすると戻す前の描画が 1 度挟まる。React はこの描画の
  // 結果を捨てて描き直すが、この描画自身も戻した値で組む —— 戻す前の位置には段が無い。
  const located = steps[progress.currentIndex];
  const restarted = located === undefined;
  if (restarted) {
    setProgress(START);
  }
  const { currentIndex, furthestIndex } = restarted ? START : progress;
  const current = located ?? steps[0];
  const panelId = useId();
  const movedRef = useRef(false);
  const currentPanelId = `${panelId}-${current.id}`;

  useEffect(() => {
    if (!movedRef.current) return;

    document.getElementById(currentPanelId)?.focus();
  }, [currentPanelId]);

  const goPrevious = useCallback(() => {
    movedRef.current = true;
    setProgress((moved) => ({ ...moved, currentIndex: Math.max(0, moved.currentIndex - 1) }));
  }, []);

  const goNext = useCallback(() => {
    movedRef.current = true;
    setProgress((moved) => {
      const next = Math.min(steps.length - 1, moved.currentIndex + 1);

      return { currentIndex: next, furthestIndex: Math.max(moved.furthestIndex, next) };
    });
  }, [steps.length]);

  /**
   * その段へ移れるか。
   *
   * 離れられなくしておらず、到達済みで、いま居る段ではなく、いま居る段を終えられているなら移れる。到達していない段へ
   * 飛べると、呼び出し元が `blocked` で持つ判定を迂回できてしまう。前へ戻る側は
   * 終えられていなくても移れる —— 戻ることは、その段を済ませたと主張しないため。
   *
   * **`index <= furthestIndex` を緩めると、飛ばした段が mount されないまま送信される。**
   * 段の中身を組み立てるかは `StepPanel` が「一度でも現在地だったか」で決めており、ここが 1 段ずつ
   * しか進ませないことがその判断の前提になっている。
   */
  const canGoTo = useCallback(
    (index: number) =>
      !locked &&
      index <= furthestIndex &&
      index !== currentIndex &&
      !(current.blocked === true && index > currentIndex),
    [current.blocked, currentIndex, furthestIndex, locked],
  );

  // 規則は `canGoTo` が 1 か所で持ち、進捗はそれを消費して押せるかを決める。ここで再検査しない
  // のは、押せない段は disabled か操作自体が無く、この関数へ届かないため。
  const goTo = useCallback((index: number) => {
    movedRef.current = true;
    setProgress((moved) => ({ ...moved, currentIndex: index }));
  }, []);

  const isLast = currentIndex === steps.length - 1;

  return (
    <div className={cn("flex flex-col gap-6", className)} data-slot="wizard-form">
      <Stepper label={`${label}の進捗`} orientation={STEPPER_ORIENTATION.HORIZONTAL}>
        {steps.map((step, index) => (
          <StepperItem
            key={step.id}
            marker={index + 1}
            passed={index < furthestIndex}
            state={stepState(index, currentIndex, furthestIndex)}
          >
            <ListItemContent>
              <ListItemTitle>
                {index <= furthestIndex && index !== currentIndex ? (
                  <WizardStepLink
                    disabled={!canGoTo(index)}
                    index={index}
                    onSelect={goTo}
                    title={step.title}
                  />
                ) : (
                  step.title
                )}
              </ListItemTitle>
            </ListItemContent>
          </StepperItem>
        ))}
      </Stepper>

      {steps.map((step, index) => (
        <StepPanel
          active={index === currentIndex}
          id={`${panelId}-${step.id}`}
          key={step.id}
          title={step.title}
        >
          {step.content}
        </StepPanel>
      ))}

      <div
        className="flex flex-wrap items-center justify-end gap-2"
        data-slot="wizard-form-actions"
      >
        <Button
          disabled={locked || currentIndex === 0}
          onClick={goPrevious}
          type="button"
          variant={BUTTON_VARIANT.OUTLINE}
        >
          {previousLabel}
        </Button>
        {isLast ? (
          <Fragment key="submit">{submit}</Fragment>
        ) : (
          <Button
            disabled={locked || current.blocked}
            // 最後の段階の操作とは別の key を与える。同じ位置の button として reconcile されると React が
            // DOM 要素を使い回し、押した瞬間に type が button から submit へ書き換わる。click の既定動作は
            // handler の後に走るため、進んだうえで form まで送信されてしまう。
            key="next"
            onClick={goNext}
            type="button"
          >
            {current.nextLabel ?? nextLabel}
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * 進捗に出す段階の状態。
 *
 * @remarks
 * 通過したことは **`currentIndex` ではなく `furthestIndex` で見る**。現在地だけで決めると、前へ
 * 戻った時点で通過済みの印が消え、済ませた入力までやり直しに見える。
 *
 * @param index - 状態を求める段階の位置。
 * @param currentIndex - いま居る段階の位置。
 * @param furthestIndex - 最も先まで進んだ段階の位置。
 * @returns 進捗に出すその段階の状態。
 */
function stepState(index: number, currentIndex: number, furthestIndex: number) {
  if (index === currentIndex) return STEPPER_STATE.CURRENT;
  if (index < furthestIndex) return STEPPER_STATE.COMPLETE;

  return STEPPER_STATE.UPCOMING;
}

/**
 * 段階 1 つぶんの領域。
 *
 * @remarks
 * 中身は到達するまで組み立てず、到達した段階は現在地を離れても DOM へ残して `hidden` で隠す。
 * unmount すると `<form action>` で送信したときにその段の入力値が送られない。`display: none` を
 * class で当てるのではなく属性で隠す。
 *
 * focus は移すが輪は描かない（`src/components/README.md` の Focus Indicators）。
 *
 * `legend` は flex の流れから外れて描かれるため `gap` が効かない。段階名と最初の入力が詰まらない
 * よう、`legend` 自身へ下の余白を持たせる。
 */
function StepPanel({
  active,
  children,
  id,
  title,
}: {
  active: boolean;
  children: ReactNode;
  id: string;
  title: string;
}) {
  // 到達済みを「一度でも現在地だったか」で数える。両者が一致する前提は `canGoTo` が持つ。
  const reached = useLatched(active);

  return (
    <fieldset
      className="flex min-w-0 flex-col gap-3 outline-hidden"
      data-slot="wizard-form-step"
      hidden={!active}
      id={id}
      tabIndex={-1}
    >
      <legend className="mb-3 font-emphasis text-base">{title}</legend>
      {reached ? children : null}
    </fieldset>
  );
}
