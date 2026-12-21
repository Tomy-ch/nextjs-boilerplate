import { beforeEach, describe, expect, it, vi } from "vitest";
import { PARSED_ENVIRONMENT } from "@/config/environment.fixture";
import { findAppError } from "@/errors/app-error";
import { ErrorKind } from "@/errors/error-kind";
import { toUserId } from "@/model/user/user";
import { serveJson, serveStatus, serveWrite } from "../../../../vitest.setup.msw";
import { getUsersQueryPerPageMax } from "../../gen/api/endpoints.zod";

const {
  getAccessToken,
  getEnvironment,
  getLogger,
  signOut,
  taintObjectReference,
  verifySession,
  warn,
} = vi.hoisted(() => {
  const warnFn = vi.fn();

  return {
    getAccessToken: vi.fn(async (): Promise<string | null> => "access-token"),
    getEnvironment: vi.fn(() => PARSED_ENVIRONMENT),
    getLogger: vi.fn(() => ({ warn: warnFn })),
    signOut: vi.fn(async (): Promise<string | null> => null),
    taintObjectReference: vi.fn(),
    verifySession: vi.fn(),
    warn: warnFn,
  };
});

vi.mock("@/config/environment", () => ({ getEnvironment }));
vi.mock("@/logging/logging.server", () => ({
  getLogger,
  reportQuietly: (run: () => void) => run(),
}));
const browserAttemptContext = vi.hoisted(() => vi.fn().mockResolvedValue(null));
const verifyRegistrationSession = vi.hoisted(() => vi.fn());
const getRegistrationAccessToken = vi.hoisted(() => vi.fn());
vi.mock("../auth/session", () => ({
  browserAttemptContext,
  getAccessToken,
  getRegistrationAccessToken,
  signOut,
  verifySession,
  verifyRegistrationSession,
}));
vi.mock("../taint/taint", () => ({ taintObjectReference }));

import {
  fetchPendingRegistrationStatus,
  findRegistration,
  findRegistrationForAttempt,
  getManagedUser,
  getManagedUserPage,
  getMyProfile,
  getMyPurchaseSummary,
  registerUser,
  updateMyProfile,
  withdrawMe,
  withdrawUser,
} from "./users";

/** 更新と退会が対象を指すのに使う内部の識別子。画面へは出さない。 */
const USER_ID = "0195f0c2-0000-7000-8000-0000000000a1";

const USERS_URL = `${PARSED_ENVIRONMENT.APP_API_BASE_URL}/v1/users`;

/** 自分を指す口。更新と退会は、まずここで識別子を解決してから対象の口を叩く。 */
const ME_URL = `${USERS_URL}/me`;
const REGISTRATION_STATUS_URL = `${ME_URL}/registration-status`;
const SUMMARY_URL = `${ME_URL}/purchases/summary`;
const USER_URL = `${USERS_URL}/:userId`;

const wireUser = {
  id: USER_ID,
  firstName: "太郎",
  lastName: "山田",
  email: "taro@example.com",
  phone: "09012345678",
  postalCode: "150-0001",
  prefecture: "東京都",
  city: "渋谷区",
  street: "神宮前 1-2-3",
  building: "サンプルマンション 101",
  deletedAt: null,
};

const profile = {
  firstName: "太郎",
  lastName: "山田",
  email: "taro@example.com",
  phone: "09012345678",
  postalCode: "150-0001",
  prefecture: "東京都",
  city: "渋谷区",
  street: "神宮前 1-2-3",
  building: "サンプルマンション 101",
};

/** 契約はキャンセル済みを集計から除くため、内訳にキャンセルの行は現れない。 */
const wireSummary = {
  period: { from: null, to: null },
  totalCount: 3,
  totalAmount: 300_000,
  itemsTotal: "2800.00",
  statusBreakdown: [
    {
      status: { id: "0195f0c2-0000-7000-8000-0000000000b1", code: 8, name: "発送済み" },
      count: 2,
      totalAmount: 200_000,
    },
    {
      status: { id: "0195f0c2-0000-7000-8000-0000000000b2", code: 9, name: "配達済み" },
      count: 1,
      totalAmount: 100_000,
    },
  ],
};

/** 登録 1 回ぶんを指す鍵。契約は表示可能 ASCII を要求する。 */
const IDEMPOTENCY_KEY = "0195f0c2-0000-7000-8000-00000000000f";

/** 投げられたエラーに付いた分類を返す。投げなければ undefined。 */
async function kindOf(run: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await run();
  } catch (error) {
    return findAppError(error)?.kind;
  }

  return undefined;
}

beforeEach(() => {
  getAccessToken.mockReset();
  getAccessToken.mockResolvedValue("access-token");
  getRegistrationAccessToken.mockReset().mockResolvedValue("registration-token");
  signOut.mockReset();
  signOut.mockResolvedValue(null);
  verifyRegistrationSession.mockReset().mockResolvedValue(null);
  verifySession.mockReset();
  verifySession.mockResolvedValue({ userId: "subject", role: "user", expiresAt: new Date() });
  taintObjectReference.mockReset();
  warn.mockReset();
});

describe("getMyProfile", () => {
  // ----- 正常系 -----
  it("契約の応答を表示用のプロフィールへ写す", async () => {
    serveJson(ME_URL, wireUser);

    await expect(getMyProfile()).resolves.toEqual(profile);
  });

  it("内部の識別子を画面へ渡さない", async () => {
    serveJson(ME_URL, wireUser);

    await expect(getMyProfile()).resolves.not.toHaveProperty("id");
  });

  it("退会日時を画面へ渡さない", async () => {
    serveJson(ME_URL, wireUser);

    await expect(getMyProfile()).resolves.not.toHaveProperty("deletedAt");
  });

  it("写したプロフィールを client へ渡せないものとして登録する", async () => {
    serveJson(ME_URL, wireUser);

    const result = await getMyProfile();

    expect(taintObjectReference).toHaveBeenCalledTimes(1);
    expect(taintObjectReference).toHaveBeenCalledWith(expect.any(String), result);
  });

  it("建物名の無い利用者の建物名を null にする", async () => {
    serveJson(ME_URL, { ...wireUser, building: undefined });

    await expect(getMyProfile()).resolves.toMatchObject({ building: null });
  });

  it("自分を指す口を認証ヘッダつきで叩く", async () => {
    const requests = serveJson(ME_URL, wireUser);

    await getMyProfile();

    expect(requests[0]?.url).toBe(ME_URL);
    expect(requests[0]?.headers.get("Authorization")).toBe("Bearer access-token");
  });

  // ----- 異常系 -----
  it("認証できないとき取得へ出さず未認証として投げる", async () => {
    const requests = serveJson(ME_URL, wireUser);
    getAccessToken.mockResolvedValue(null);

    await expect(kindOf(getMyProfile)).resolves.toBe(ErrorKind.UNAUTHENTICATED);
    expect(requests).toHaveLength(0);
  });

  it("応答が契約と一致しないとき internal として投げる", async () => {
    serveJson(ME_URL, { ...wireUser, email: "メールではない" });

    await expect(kindOf(getMyProfile)).resolves.toBe(ErrorKind.INTERNAL);
  });
});

describe("getMyPurchaseSummary", () => {
  // ----- 正常系 -----
  it("契約の集計を表示用の内訳へ写す", async () => {
    serveJson(SUMMARY_URL, wireSummary);

    await expect(getMyPurchaseSummary()).resolves.toEqual({
      totalCount: 3,
      totalAmount: 300_000,
      breakdown: [
        {
          statusId: "0195f0c2-0000-7000-8000-0000000000b1",
          statusName: "発送済み",
          count: 2,
          totalAmount: 200_000,
        },
        {
          statusId: "0195f0c2-0000-7000-8000-0000000000b2",
          statusName: "配達済み",
          count: 1,
          totalAmount: 100_000,
        },
      ],
    });
  });

  it("集計の口を叩く", async () => {
    const requests = serveJson(SUMMARY_URL, wireSummary);

    await getMyPurchaseSummary();

    expect(requests[0]?.url).toBe(SUMMARY_URL);
  });

  it("契約が返した表示順のまま内訳を保つ", async () => {
    serveJson(SUMMARY_URL, {
      ...wireSummary,
      statusBreakdown: [...wireSummary.statusBreakdown].reverse(),
    });

    const summary = await getMyPurchaseSummary();

    expect(summary.breakdown.map(({ statusName }) => statusName)).toEqual(["配達済み", "発送済み"]);
  });

  it("購入が 1 件も無いときゼロ値と空の内訳を返す", async () => {
    serveJson(SUMMARY_URL, {
      period: { from: null, to: null },
      totalCount: 0,
      totalAmount: 0,
      itemsTotal: "0",
      statusBreakdown: [],
    });

    await expect(getMyPurchaseSummary()).resolves.toEqual({
      totalCount: 0,
      totalAmount: 0,
      breakdown: [],
    });
  });

  // ----- 異常系 -----
  it("応答が契約と一致しないとき internal として投げる", async () => {
    serveJson(SUMMARY_URL, { ...wireSummary, totalCount: "3" });

    await expect(kindOf(getMyPurchaseSummary)).resolves.toBe(ErrorKind.INTERNAL);
  });
});

describe("updateMyProfile", () => {
  // ----- 正常系 -----
  it("更新後のプロフィールを表示用の型で返す", async () => {
    serveJson(ME_URL, wireUser);
    serveWrite("put", USER_URL, { ...wireUser, city: "港区" });

    await expect(updateMyProfile({ ...profile, city: "港区" })).resolves.toMatchObject({
      city: "港区",
    });
  });

  it("更新後のプロフィールを client へ渡せないものとして登録する", async () => {
    serveJson(ME_URL, wireUser);
    serveWrite("put", USER_URL, wireUser);

    const result = await updateMyProfile(profile);

    expect(taintObjectReference).toHaveBeenCalledTimes(1);
    expect(taintObjectReference).toHaveBeenCalledWith(expect.any(String), result);
  });

  it("自分の識別子を解決してから対象の口を PUT で叩く", async () => {
    const resolved = serveJson(ME_URL, wireUser);
    const updates = serveWrite("put", USER_URL, wireUser);

    await updateMyProfile(profile);

    expect(resolved[0]?.url).toBe(ME_URL);
    expect(updates[0]?.url).toBe(`${USERS_URL}/${USER_ID}`);
    expect(updates[0]?.method).toBe("PUT");
  });

  it("契約が要求する全項目を本文へ載せる", async () => {
    serveJson(ME_URL, wireUser);
    const updates = serveWrite("put", USER_URL, wireUser);

    await updateMyProfile(profile);

    await expect(updates[0]?.json()).resolves.toEqual(profile);
  });

  it("建物名が空でも項目ごと落とさずに送る", async () => {
    serveJson(ME_URL, wireUser);
    const updates = serveWrite("put", USER_URL, { ...wireUser, building: undefined });

    await updateMyProfile({ ...profile, building: null });

    await expect(updates[0]?.json()).resolves.toMatchObject({ building: null });
  });

  it("建物名の無い応答の建物名を null にする", async () => {
    serveJson(ME_URL, wireUser);
    serveWrite("put", USER_URL, { ...wireUser, building: undefined });

    await expect(updateMyProfile(profile)).resolves.toMatchObject({ building: null });
  });

  // ----- 異常系 -----
  it("識別子を解決できないとき更新を送らない", async () => {
    serveJson(ME_URL, { ...wireUser, email: "メールではない" });
    const updates = serveWrite("put", USER_URL, wireUser);

    await expect(kindOf(() => updateMyProfile(profile))).resolves.toBe(ErrorKind.INTERNAL);
    expect(updates).toHaveLength(0);
  });

  it("更新が拒まれたときその分類のまま投げる", async () => {
    serveJson(ME_URL, wireUser);
    serveStatus("put", USER_URL, 409);

    await expect(kindOf(() => updateMyProfile(profile))).resolves.toBe(ErrorKind.CONFLICT);
  });
});

describe("withdrawMe", () => {
  // ----- 正常系 -----
  it("自分の識別子を解決してから対象の口を DELETE で叩く", async () => {
    serveJson(ME_URL, wireUser);
    const withdrawals = serveStatus("delete", USER_URL, 204);

    await withdrawMe();

    expect(withdrawals[0]?.url).toBe(`${USERS_URL}/${USER_ID}`);
    expect(withdrawals[0]?.method).toBe("DELETE");
  });

  it("退会開始時の世代を指定してセッションを終了する", async () => {
    browserAttemptContext.mockResolvedValueOnce({ generation: "current" });
    serveJson(ME_URL, wireUser);
    serveStatus("delete", USER_URL, 204);
    await withdrawMe();
    expect(signOut).toHaveBeenCalledWith("current");
  });

  it("退会 API が 204 を返したら signOut を 1 回呼ぶ", async () => {
    serveJson(ME_URL, wireUser);
    serveStatus("delete", USER_URL, 204);

    await withdrawMe();

    expect(signOut).toHaveBeenCalledOnce();
  });

  it("IdP のログアウトへの送り先をそのまま渡す", async () => {
    serveJson(ME_URL, wireUser);
    serveStatus("delete", USER_URL, 204);
    signOut.mockResolvedValue("https://idp.example.test/oidc/logout");

    await expect(withdrawMe()).resolves.toBe("https://idp.example.test/oidc/logout");
  });

  it("終わらせる口を持たない IdP なら、送り先を返さず記録も残さない", async () => {
    serveJson(ME_URL, wireUser);
    serveStatus("delete", USER_URL, 204);
    signOut.mockResolvedValue(null);

    await expect(withdrawMe()).resolves.toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  // ----- 異常系 -----
  it("退会 API が 204 の後に signOut が失敗すると null と警告を返す", async () => {
    serveJson(ME_URL, wireUser);
    serveStatus("delete", USER_URL, 204);
    signOut.mockRejectedValue(new Error("idp down"));

    await expect(withdrawMe()).resolves.toBeNull();
    expect(warn).toHaveBeenCalledWith(
      "退会後の IdP session 終了に失敗しました",
      expect.objectContaining({ cause: expect.stringContaining("idp down") }),
    );
  });

  it("識別子を解決できないとき退会を送らない", async () => {
    serveJson(ME_URL, { ...wireUser, email: "メールではない" });
    const withdrawals = serveStatus("delete", USER_URL, 204);

    await expect(kindOf(withdrawMe)).resolves.toBe(ErrorKind.INTERNAL);
    expect(withdrawals).toHaveLength(0);
  });

  it("進行中の購入が残って拒まれたとき session を終わらせずに投げる", async () => {
    serveJson(ME_URL, wireUser);
    serveStatus("delete", USER_URL, 409);

    await expect(kindOf(withdrawMe)).resolves.toBe(ErrorKind.CONFLICT);
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe("findRegistration", () => {
  // ----- 正常系 -----
  it("身元があり記録もあれば登録済みと答える", async () => {
    serveJson(REGISTRATION_STATUS_URL, { status: "registered" });

    await expect(findRegistration()).resolves.toBe("registered");
  });

  it("登録済みでもロール未確定ならログイン継続を要求する", async () => {
    verifyRegistrationSession.mockResolvedValue({
      userId: "subject",
      role: null,
      expiresAt: new Date(),
      attempt: "registration-attempt",
      returnUrl: "/mypage",
      registration: "registered",
    });
    const requests = serveJson(REGISTRATION_STATUS_URL, { status: "registered" });

    await expect(findRegistration()).resolves.toBe("ready");
    expect(requests.map((request) => request.headers.get("authorization"))).toEqual([
      "Bearer registration-token",
    ]);
    expect(verifySession).not.toHaveBeenCalled();
  });

  it("登録待ちで登録可能なら未登録と答える", async () => {
    verifyRegistrationSession.mockResolvedValue({ attempt: "current" });
    serveJson(REGISTRATION_STATUS_URL, { status: "eligible" });
    await expect(findRegistration()).resolves.toBe("unregistered");
    expect(verifySession).not.toHaveBeenCalled();
  });

  it("通常セッションの主体が登録可能に変わった場合は再認証を求める", async () => {
    serveJson(REGISTRATION_STATUS_URL, { status: "eligible" });

    await expect(findRegistration()).resolves.toBe("unauthenticated");
  });

  // ----- 異常系 -----
  it("身元が無ければ、記録を引かずに未認証と答える", async () => {
    verifySession.mockResolvedValue(null);
    const requests = serveJson(REGISTRATION_STATUS_URL, { status: "registered" });

    await expect(findRegistration()).resolves.toBe("unauthenticated");
    expect(requests).toHaveLength(0);
  });

  it("上流が資格情報を拒否した場合は未登録と判定しない", async () => {
    const requests = serveStatus("get", REGISTRATION_STATUS_URL, 401);

    await expect(kindOf(findRegistration)).resolves.toBe(ErrorKind.UNAUTHENTICATED);
    expect(requests.map((request) => request.headers.get("authorization"))).toEqual([
      "Bearer access-token",
    ]);
  });

  it("利用不可なら権限不足として拒否する", async () => {
    serveJson(REGISTRATION_STATUS_URL, { status: "unavailable" });

    await expect(kindOf(findRegistration)).resolves.toBe(ErrorKind.PERMISSION_DENIED);
  });

  it("状態を判定できない場合は障害として扱う", async () => {
    serveStatus("get", REGISTRATION_STATUS_URL, 503);

    await expect(kindOf(findRegistration)).resolves.toBe(ErrorKind.UNAVAILABLE);
  });

  it("契約にない状態は判定結果として扱わない", async () => {
    serveJson(REGISTRATION_STATUS_URL, { status: "unexpected" });

    await expect(kindOf(findRegistration)).resolves.toBe(ErrorKind.INTERNAL);
  });
});

describe("registerUser", () => {
  // ----- 正常系 -----
  it("登録用の資格情報で入力を契約の形で送る", async () => {
    getAccessToken.mockResolvedValue(null);
    const requests = serveWrite("post", USERS_URL, wireUser);

    await registerUser(profile, IDEMPOTENCY_KEY);

    expect(requests[0]?.method).toBe("POST");
    expect(requests[0]?.headers.get("authorization")).toBe("Bearer registration-token");
    await expect(requests[0]?.json()).resolves.toEqual(profile);
  });

  it("渡された冪等キーをヘッダへ載せる", async () => {
    const requests = serveWrite("post", USERS_URL, wireUser);

    await registerUser(profile, IDEMPOTENCY_KEY);

    expect(requests[0]?.headers.get("Idempotency-Key")).toBe(IDEMPOTENCY_KEY);
  });

  // ----- 異常系 -----
  it("競合はそのまま分類として投げる", async () => {
    serveStatus("post", USERS_URL, 409);

    expect(await kindOf(() => registerUser(profile, IDEMPOTENCY_KEY))).toBe(ErrorKind.CONFLICT);
  });
});

/** 呼び出し側が決める 1 ページの件数。契約の上限ではなく、画面が読める量として渡される。 */
const PER_PAGE = 20;

describe("getManagedUserPage", () => {
  // ----- 正常系 -----
  it("契約の応答を、位置と全件数を持つ 1 ページへ写す", async () => {
    serveJson(USERS_URL, { users: [wireUser], total: 45, limit: 20, offset: 20 });

    await expect(getManagedUserPage({ page: 2, perPage: PER_PAGE })).resolves.toEqual({
      items: [
        {
          id: USER_ID,
          firstName: "太郎",
          lastName: "山田",
          email: "taro@example.com",
          phone: "09012345678",
          deletedAt: null,
        },
      ],
      total: 45,
      perPage: 20,
      offset: 20,
    });
  });

  it("写し終えた利用者を 1 件ずつ client へ渡せないものとして登録する", async () => {
    serveJson(USERS_URL, {
      users: [wireUser, { ...wireUser, id: "0195f0c2-0000-7000-8000-0000000000a2" }],
      total: 2,
      limit: 20,
      offset: 0,
    });

    const page = await getManagedUserPage({ page: 1, perPage: PER_PAGE });

    expect(taintObjectReference).toHaveBeenCalledTimes(2);
    expect(taintObjectReference).toHaveBeenCalledWith(expect.any(String), page.items[0]);
    expect(taintObjectReference).toHaveBeenCalledWith(expect.any(String), page.items[1]);
  });

  it("ページ番号と 1 ページの件数をクエリへ載せる", async () => {
    const requests = serveJson(USERS_URL, { users: [], total: 0, limit: 20, offset: 0 });

    await getManagedUserPage({ page: 3, perPage: PER_PAGE });

    const url = new URL(requests[0]?.url ?? "");

    expect(url.searchParams.get("page")).toBe("3");
    expect(url.searchParams.get("perPage")).toBe(String(PER_PAGE));
  });

  it("有効だけを求めるとき active を真として送る", async () => {
    const requests = serveJson(USERS_URL, { users: [], total: 0, limit: 20, offset: 0 });

    await getManagedUserPage({ page: 1, perPage: PER_PAGE, active: true });

    expect(new URL(requests[0]?.url ?? "").searchParams.get("active")).toBe("true");
  });

  it("退会済みだけを求めるとき active を偽として送る", async () => {
    const requests = serveJson(USERS_URL, { users: [], total: 0, limit: 20, offset: 0 });

    await getManagedUserPage({ page: 1, perPage: PER_PAGE, active: false });

    expect(new URL(requests[0]?.url ?? "").searchParams.get("active")).toBe("false");
  });

  it("区別しないときは active そのものを送らない", async () => {
    const requests = serveJson(USERS_URL, { users: [], total: 0, limit: 20, offset: 0 });

    await getManagedUserPage({ page: 1, perPage: PER_PAGE });

    expect(new URL(requests[0]?.url ?? "").searchParams.has("active")).toBe(false);
  });

  it("退会済みの利用者は退会日時を伴って届く", async () => {
    serveJson(USERS_URL, {
      users: [{ ...wireUser, deletedAt: "2026-08-01T00:00:00Z" }],
      total: 1,
      limit: 20,
      offset: 0,
    });

    await expect(
      getManagedUserPage({ page: 1, perPage: PER_PAGE }).then((page) => page.items[0]?.deletedAt),
    ).resolves.toBe("2026-08-01T00:00:00Z");
  });

  it("契約が受け付ける件数の上限そのものは通す", async () => {
    const requests = serveJson(USERS_URL, { users: [], total: 0, limit: 20, offset: 0 });

    await getManagedUserPage({ page: 1, perPage: getUsersQueryPerPageMax });

    expect(new URL(requests[0]?.url ?? "").searchParams.get("perPage")).toBe(
      String(getUsersQueryPerPageMax),
    );
  });

  // ----- 異常系 -----
  it("契約が拒むページ番号は送る前に止める", async () => {
    const requests = serveJson(USERS_URL, { users: [], total: 0, limit: 20, offset: 0 });

    await expect(getManagedUserPage({ page: 0, perPage: PER_PAGE })).rejects.toThrow();
    expect(requests).toHaveLength(0);
  });

  it("契約の上限を 1 件超える件数は送る前に止める", async () => {
    const requests = serveJson(USERS_URL, { users: [], total: 0, limit: 20, offset: 0 });

    await expect(
      getManagedUserPage({ page: 1, perPage: getUsersQueryPerPageMax + 1 }),
    ).rejects.toThrow();
    expect(requests).toHaveLength(0);
  });

  it("役割が足りなければ、その分類のまま投げる", async () => {
    serveStatus("get", USERS_URL, 403);

    await expect(kindOf(() => getManagedUserPage({ page: 1, perPage: PER_PAGE }))).resolves.toBe(
      ErrorKind.PERMISSION_DENIED,
    );
  });
});

describe("getManagedUser", () => {
  // ----- 正常系 -----
  it("受け取った識別子の利用者を、一覧と同じ項目へ写す", async () => {
    const reads = serveJson(USER_URL, wireUser);

    await expect(getManagedUser(toUserId(USER_ID))).resolves.toEqual({
      id: USER_ID,
      firstName: "太郎",
      lastName: "山田",
      email: "taro@example.com",
      phone: "09012345678",
      deletedAt: null,
    });
    expect(reads[0]?.url).toBe(`${USERS_URL}/${USER_ID}`);
  });

  it("退会済みの利用者は退会日時を伴って届く", async () => {
    serveJson(USER_URL, { ...wireUser, deletedAt: "2026-09-01T00:00:00Z" });

    const user = await getManagedUser(toUserId(USER_ID));

    expect(user.deletedAt).toBe("2026-09-01T00:00:00Z");
  });

  it("写し終えた利用者を client へ渡せないものとして登録する", async () => {
    serveJson(USER_URL, wireUser);

    const user = await getManagedUser(toUserId(USER_ID));

    expect(taintObjectReference).toHaveBeenCalledWith(expect.any(String), user);
  });

  // ----- 異常系 -----
  it("見つからなければ、その分類のまま投げる", async () => {
    serveStatus("get", USER_URL, 404);

    await expect(kindOf(() => getManagedUser(toUserId(USER_ID)))).resolves.toBe(
      ErrorKind.NOT_FOUND,
    );
  });
});

describe("withdrawUser", () => {
  // ----- 正常系 -----
  it("受け取った識別子の口を DELETE で叩く", async () => {
    const withdrawals = serveStatus("delete", USER_URL, 204);

    await withdrawUser(toUserId(USER_ID));

    expect(withdrawals[0]?.url).toBe(`${USERS_URL}/${USER_ID}`);
    expect(withdrawals[0]?.method).toBe("DELETE");
  });

  it("操作した側の session は畳まない", async () => {
    serveStatus("delete", USER_URL, 204);

    await withdrawUser(toUserId(USER_ID));

    expect(signOut).not.toHaveBeenCalled();
  });

  it("自分の識別子を解決しない", async () => {
    const me = serveJson(ME_URL, wireUser);
    serveStatus("delete", USER_URL, 204);

    await withdrawUser(toUserId(USER_ID));

    expect(me).toHaveLength(0);
  });

  // ----- 異常系 -----
  it("進行中の購入が残って拒まれたら、その分類のまま投げる", async () => {
    serveStatus("delete", USER_URL, 409);

    await expect(kindOf(() => withdrawUser(toUserId(USER_ID)))).resolves.toBe(ErrorKind.CONFLICT);
  });

  it("役割が足りなければ、その分類のまま投げる", async () => {
    serveStatus("delete", USER_URL, 403);

    await expect(kindOf(() => withdrawUser(toUserId(USER_ID)))).resolves.toBe(
      ErrorKind.PERMISSION_DENIED,
    );
  });
});

describe("findRegistrationForAttempt", () => {
  it.each(["eligible", "registered"])("現在の試行には %s を返す", async (status) => {
    verifyRegistrationSession.mockResolvedValue({ attempt: "current" });
    const requests = serveJson(REGISTRATION_STATUS_URL, { status });

    await expect(findRegistrationForAttempt("current")).resolves.toBe(status);
    expect(requests[0]?.headers.get("authorization")).toBe("Bearer registration-token");
  });

  it.each([
    { name: "登録セッションがない", pending: null },
    { name: "別の試行に切り替わった", pending: { attempt: "other" } },
  ])("$name ときは照会せず未認証として拒否する", async ({ pending }) => {
    verifyRegistrationSession.mockResolvedValue(pending);
    const requests = serveJson(REGISTRATION_STATUS_URL, { status: "eligible" });

    await expect(kindOf(() => findRegistrationForAttempt("current"))).resolves.toBe(
      ErrorKind.UNAUTHENTICATED,
    );
    expect(requests).toHaveLength(0);
  });

  it("現在の試行でも利用不可なら権限不足として拒否する", async () => {
    verifyRegistrationSession.mockResolvedValue({ attempt: "current" });
    serveJson(REGISTRATION_STATUS_URL, { status: "unavailable" });

    await expect(kindOf(() => findRegistrationForAttempt("current"))).resolves.toBe(
      ErrorKind.PERMISSION_DENIED,
    );
  });
});

describe("fetchPendingRegistrationStatus", () => {
  it("登録用の資格情報で照会し利用不可の状態をそのまま返す", async () => {
    const requests = serveJson(REGISTRATION_STATUS_URL, { status: "unavailable" });

    await expect(fetchPendingRegistrationStatus()).resolves.toBe("unavailable");
    expect(requests[0]?.headers.get("authorization")).toBe("Bearer registration-token");
  });

  it("登録用の資格情報がなければ通常の資格情報に切り替えず拒否する", async () => {
    getRegistrationAccessToken.mockResolvedValue(null);
    const requests = serveJson(REGISTRATION_STATUS_URL, { status: "eligible" });

    await expect(kindOf(fetchPendingRegistrationStatus)).resolves.toBe(ErrorKind.UNAUTHENTICATED);
    expect(requests).toHaveLength(0);
    expect(getAccessToken).not.toHaveBeenCalled();
  });
});
