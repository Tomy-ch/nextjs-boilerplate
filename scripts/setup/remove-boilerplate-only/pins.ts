/**
 * 剥がしで参照が消える action pin。判定は [lib](../lib/actions-pin.ts) が持つ。
 *
 * @remarks
 * `.github/actions-pin.toml` は「どの workflow も参照しないエントリ」で
 * [`make actions-pin-check`](../../../.makefiles/tools/actions-pin.mk) が落ちます。workflow を
 * まるごと消す剥がしは、その workflow だけが使っていた pin を必ず孤児にします。
 *
 * 宣言をロックファイルの外に持つ理由は [lib](../lib/actions-pin.ts) が持ちます。
 */

/**
 * 剥がしと同時に孤児になる action。
 *
 * @remarks
 * 版ではなく action の名前で宣言します。pin を上げるたびに書き換える宣言は、上げた人が
 * 気づかない場所で腐ります。
 *
 * 剥がしで消える workflow だけが参照し、剥がした後に参照元がなくなる action をここへ加えます。
 */
export const ORPHANED_ACTIONS: readonly string[] = [];
