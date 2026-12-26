/**
 * 機械の余力から負荷の帯を決める。
 *
 * @remarks
 * 使用率と作業ツリー数を使い分ける根拠は [.makefiles/README.md](../../.makefiles/README.md) の `load-status` が持つ。
 */

/** 機械の負荷の帯。 */
type LoadBand = "full" | "low" | "ci-first";

export type BandResolution = {
  readonly band: LoadBand;
  /** 1 窓あたりに割り当てる CPU 数。1 を下回らない。 */
  readonly cpuShare: number;
  /** 帯を決めた根拠。出力へそのまま載せ、判定を黙らせない。 */
  readonly reason: string;
};

/** 1 分間の負荷平均を論理 CPU 数で割った値がこのしきい値以上なら、飽和と見なす。 */
const SATURATED_UTILIZATION = 1;

/** ここを超えたら働いていると見なす。 */
const BUSY_UTILIZATION = 0.5;

/**
 * 実測の使用率と作業ツリーの数から帯を決める。
 *
 * @param input - 作業ツリーの数（1 未満は 1）・論理 CPU 数（1 未満は 1）・直近 1 分の load average（負値は 0）
 * @returns 帯と、1 窓あたりの CPU 数と、帯を決めた根拠
 */
export function resolveBand(input: {
  worktrees: number;
  cpus: number;
  loadAverage: number;
}): BandResolution {
  const worktrees = Math.max(1, Math.trunc(input.worktrees));
  const cpus = Math.max(1, Math.trunc(input.cpus));
  const loadAverage = Math.max(0, input.loadAverage);
  const cpuShare = Math.max(1, Math.floor(cpus / worktrees));
  const utilization = loadAverage / cpus;
  const measured = `使用率 ${utilization.toFixed(2)}（load ${loadAverage.toFixed(2)} / CPU ${cpus}）、作業ツリー ${worktrees} → 1 窓あたり ${cpuShare}`;

  if (utilization >= SATURATED_UTILIZATION) {
    return {
      band: "ci-first",
      cpuShare,
      reason: `${measured}。飽和しており、ここでの失敗は変更に起因すると信じられないため、重い検査は CI に任せてください。`,
    };
  }

  if (utilization >= BUSY_UTILIZATION) {
    return {
      band: "low",
      cpuShare,
      reason: `${measured}。働いているため、重い検査は並列度を落として走らせてください。`,
    };
  }

  return {
    band: "full",
    cpuShare,
    reason: `${measured}。余力があるため、重い検査を手元で走らせられます。`,
  };
}
