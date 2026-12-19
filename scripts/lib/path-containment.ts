import { isAbsolute, relative, sep } from "node:path";

/**
 * 解決済みのパスが、基準ディレクトリの外にあるか。
 *
 * @remarks
 * `..` で始まるだけの名前（`..notes.md`）は中にある。Windows で別ドライブを指すと、`relative` は
 * 相対にできず絶対パスを返す。
 *
 * @param root - 基準ディレクトリの絶対パス。
 * @param target - 判定する絶対パス。
 * @returns 基準の外なら真。基準そのものと、その配下は偽。
 */
export function isOutsideRoot(root: string, target: string): boolean {
  const fromRoot = relative(root, target);
  return fromRoot === ".." || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot);
}
