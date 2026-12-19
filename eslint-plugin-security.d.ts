/** ESLint の設定に必要な規則表だけを宣言する。 */
declare module "eslint-plugin-security" {
  const plugin: { rules: Record<string, unknown> };
  export default plugin;
}
