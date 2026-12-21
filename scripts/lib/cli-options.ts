// CLI オプションの読み取り。入力エラーの扱いは `scripts/README.md` を参照。

/**
 * `--name value` の並びを表に読む。
 *
 * @param argv - `--name value` の並び。オプション以外を含まない
 * @returns 名前から値への表。同じ名前が複数あれば最後の値。
 * @throws 並びが `--name value` の対になっていないとき
 */
export function parseOptions(argv: readonly string[]): Map<string, string> {
  const options = new Map<string, string>();

  for (let position = 0; position < argv.length; position += 2) {
    const name = argv[position];
    const value = argv[position + 1];

    if (name === undefined || value === undefined || !name.startsWith("--")) {
      throw new Error(`引数の並びが読めません: ${argv.join(" ")}`);
    }

    options.set(name.slice(2), value);
  }

  return options;
}

/**
 * 欠かせないオプションを取り出す。
 *
 * @param options - {@link parseOptions} が読んだ表
 * @param name - `--` を除いた名前
 * @returns その値
 * @throws 渡されていないとき
 */
export function requireOption(options: ReadonlyMap<string, string>, name: string): string {
  const value = options.get(name);

  if (value === undefined) {
    throw new Error(`--${name} を渡してください`);
  }

  return value;
}
