/**
 * IdP を通さずに session を発行する画面。
 *
 * @remarks
 * 開発用アクセスを許可した環境で開きます（[機能要件](../../../docs/spec/route/dev/session/page.function.md)）。
 */
export const DEV_SESSION_PATH = "/dev/session";

/**
 * 発行の指定を受け取り、認可の応答として返す口。
 *
 * @remarks
 * 認可の往復の途中で開かれたときの送信先です。**Server Action ではなく**素の form 送信を受ける
 * Route Handler です。`redirect()` は Route Handler へ遷移できないためです
 * （[README](./README.md#design-decisions)）。
 */
export const DEV_AUTHORIZE_PATH = "/dev/session/authorize";

/** 戻り先を持ち回るための検索条件の名前。 */
export const RETURN_URL_PARAM = "returnUrl";

/**
 * 要求と応答を対応づける値を持ち回るための検索条件の名前。
 *
 * @remarks
 * 認可の開始先をこの画面へ向けている（`AUTH_MODE=dev`）ときだけ載ります。載っていれば、発行の
 * 結果を `/api/auth/callback` へ返します。
 */
export const STATE_PARAM = "state";
