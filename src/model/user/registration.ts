/**
 * いま操作している主体が、この系の利用者としてどの段階にいるか。
 *
 * @remarks
 * 認証と登録は別の状態で、前者はログインでしか、後者は登録でしか解消しません
 * （`docs/spec/route/auth/onboarding/page.function.md#actor-and-ownership`）。
 */
export type RegistrationStatus = "unauthenticated" | "unregistered" | "ready" | "registered";
