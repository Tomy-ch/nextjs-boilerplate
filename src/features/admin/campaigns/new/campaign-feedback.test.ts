import { describe, expect, it } from "vitest";

import { ErrorKind } from "@/errors/error-kind";
import { type FieldErrors, failedActionState, idleActionState } from "@/model/action-state";

import { closesConfirmation } from "./campaign-feedback";
import {
  CAMPAIGN_CODE_CONFLICT_MESSAGE,
  type CreateCampaignField,
  type CreateCampaignState,
} from "./form-state";

const idle: CreateCampaignState = idleActionState();

/** この画面の失敗の結果を組む。 */
function failed(options: {
  formError?: string | null;
  fieldErrors?: FieldErrors<CreateCampaignField>;
  kind?: ErrorKind;
}): CreateCampaignState {
  return failedActionState<never, CreateCampaignField>(options);
}

describe("closesConfirmation", () => {
  // ----- 正常系 -----
  it("欄の誤りが返ったら閉じる", () => {
    expect(
      closesConfirmation(failed({ formError: null, fieldErrors: { totalLimit: ["枚数の文言"] } })),
    ).toBe(true);
  });

  it("コードの重複で拒まれたら、コードの欄へ戻すため閉じる", () => {
    expect(
      closesConfirmation(
        failed({
          formError: null,
          fieldErrors: { code: [CAMPAIGN_CODE_CONFLICT_MESSAGE] },
          kind: ErrorKind.CONFLICT,
        }),
      ),
    ).toBe(true);
  });

  it("全体の文言だけの失敗では閉じない", () => {
    expect(closesConfirmation(failed({ formError: "混雑", kind: ErrorKind.UNAVAILABLE }))).toBe(
      false,
    );
  });

  it("欄の誤りが空の一覧なら閉じない", () => {
    expect(closesConfirmation(failed({ formError: "失敗", fieldErrors: {} }))).toBe(false);
  });

  it("まだ結果が無ければ閉じない", () => {
    expect(closesConfirmation(idle)).toBe(false);
  });
});
