import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  COMPRESSED_SUFFIX,
  type CodexCounts,
  countCodexEvents,
  decodeCodexTranscript,
  isCodexTranscriptPath,
} from "./codex.js";
import { type Event, parseTranscript, withinWindow } from "./events.js";
import type { ClosedLoopWindow } from "./marks-store.js";
import { toObservation } from "./observation.js";
import { markAt } from "./phases.js";
import { countEvents, toProjectSlug } from "./transcript.js";

/**
 * Codex が管理する記録への実パスを得る。
 * @remarks
 * 記録は、終了時にアーカイブへ移動したり、後から圧縮されたりする。別名の記録を探索せず、元のファイル名と、
 * それに圧縮の拡張子を足した名前だけで照合する。先に見つかったものが検証に落ちたら、残りの候補へは切り替えない。
 * @param source - 窓に記録した Codex の参照
 * @returns 許可した保管先にある記録の実パス
 */
function codexFile(source: NonNullable<ClosedLoopWindow["codex"]>): string | undefined {
  const { CODEX_HOME: codexHome } = process.env;
  const home = path.resolve(codexHome || path.join(os.homedir(), ".codex"));
  const sessions = path.join(home, "sessions");
  const archives = path.join(home, "archived_sessions");
  const recorded = source.transcriptPath;
  if (![sessions, archives].some((directory) => isCodexTranscriptPath(directory, recorded))) {
    return undefined;
  }
  const archived = path.join(archives, path.basename(recorded));
  const candidate = [
    recorded,
    archived,
    `${recorded}${COMPRESSED_SUFFIX}`,
    `${archived}${COMPRESSED_SUFFIX}`,
  ].find((entry) => fs.lstatSync(entry, { throwIfNoEntry: false }) !== undefined);
  if (candidate === undefined) return undefined;
  const file = fs.realpathSync(candidate);
  for (const directory of [sessions, archives]) {
    if (fs.existsSync(directory) && isCodexTranscriptPath(fs.realpathSync(directory), file)) {
      return file;
    }
  }
  return undefined;
}

/**
 * 記録の作業ディレクトリが対象の Git 作業ツリーに属するか調べる。
 * @param root - 作業ツリーの実パス
 * @param cwd - 記録内の作業ディレクトリ
 * @returns 同じ作業ツリーに属する場合は true
 */
function ownsDirectory(root: string, cwd: string): boolean {
  if (!path.isAbsolute(cwd)) return false;
  try {
    const candidate = fs.realpathSync(cwd);
    const relative = path.relative(root, candidate);
    if (relative === ".." || relative.startsWith(`..${path.sep}`)) return false;
    const checkout = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: candidate,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trimEnd();
    return fs.realpathSync(checkout) === root;
  } catch {
    return false;
  }
}

/**
 * 対象セッションの記録を読み、閉じた窓の件数を集計する。
 * @param source - 窓と記録の対応
 * @param from - 窓を開いた epoch 秒
 * @param to - 窓を閉じた epoch 秒
 * @returns 観測できた集計値
 */
function readCodexCounts(
  source: NonNullable<ClosedLoopWindow["codex"]>,
  from: number | null,
  to: number | null,
): CodexCounts | undefined {
  if (from === null || to === null) return undefined;
  try {
    const file = codexFile(source);
    if (file === undefined) return undefined;
    const fd = fs.openSync(
      file,
      fs.constants.O_RDONLY | fs.constants.O_NONBLOCK | fs.constants.O_NOFOLLOW,
    );
    try {
      if (!fs.fstatSync(fd).isFile()) return undefined;
      const root = fs.realpathSync(source.root);
      const owned = new Map<string, boolean>();
      return countCodexEvents(decodeCodexTranscript(file, fs.readFileSync(fd)), {
        id: source.sessionId,
        from,
        to,
        /**
         * 同じディレクトリの所属判定を再利用する。
         * @param cwd - 記録内の作業ディレクトリ
         * @returns 対象の作業ツリーに属する場合は true
         */
        ownsDirectory(cwd) {
          const known = owned.get(cwd);
          if (known !== undefined) return known;
          const result = ownsDirectory(root, cwd);
          owned.set(cwd, result);
          return result;
        },
      });
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return undefined;
  }
}

/**
 * 窓に紐づく Claude の記録から、出所を照合できた出来事を取得します。
 *
 * @param source - 窓に記録したセッション、作業ツリー、記録ファイル
 * @param from - 窓を開いた時刻（epoch 秒）
 * @param to - 窓を閉じた時刻（epoch 秒）
 * @returns 対象の記録を読めなければ空の出来事列
 */
function readClaudeEvents(
  source: NonNullable<ClosedLoopWindow["claude"]>,
  from: number,
  to: number,
): readonly Event[] {
  if (!/^[A-Za-z0-9_-]+$/.test(source.sessionId)) return [];

  try {
    const { CLAUDE_CONFIG_DIR: configDir } = process.env;
    const projects = path.resolve(configDir || path.join(os.homedir(), ".claude"), "projects");
    const slug = toProjectSlug(source.root);
    const expected = path.join(projects, slug);
    const recorded = source.transcriptPath;
    if (path.dirname(recorded) !== expected || path.extname(recorded) !== ".jsonl") return [];
    const project = path.join(fs.realpathSync(projects), slug);
    const file = path.join(project, path.basename(recorded));
    if (fs.realpathSync(recorded) !== file) return [];

    const fd = fs.openSync(
      file,
      fs.constants.O_RDONLY | fs.constants.O_NONBLOCK | fs.constants.O_NOFOLLOW,
    );
    try {
      if (!fs.fstatSync(fd).isFile()) return [];
      const root = fs.realpathSync(source.root);
      const owned = new Map<string, boolean>();
      const events = parseTranscript(fs.readFileSync(fd, "utf8").split("\n"), {
        sessionId: source.sessionId,
        ownsDirectory(cwd) {
          const known = owned.get(cwd);
          if (known !== undefined) return known;
          const result = ownsDirectory(root, cwd);
          owned.set(cwd, result);
          return result;
        },
      });
      return withinWindow(events, from, to);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return [];
  }
}

/**
 * 送信と手元の報告で共通の窓の観測を作る。
 *
 * @param window - 打刻とセッション記録の参照を含む窓。
 * @returns 定量値と、任意の読解に使える範囲の Claude Code の出来事。
 */
export function readWindowObservation(window: ClosedLoopWindow) {
  const openedAt = markAt(window, "openedAt");
  const closedAt = markAt(window, "closedAt");
  const source = window.codex;
  const inWindow =
    source === undefined && window.claude !== undefined && openedAt !== null && closedAt !== null
      ? readClaudeEvents(window.claude, openedAt, closedAt)
      : [];
  const codexCounts =
    source === undefined ? undefined : readCodexCounts(source, openedAt, closedAt);
  const hasMaterial = inWindow.length > 0 || codexCounts !== undefined;
  const observation = {
    ...toObservation(window, inWindow.length > 0 ? countEvents(inWindow) : undefined),
    ...(source === undefined ? {} : { client: "codex" as const, ...codexCounts }),
  };
  return { observation, claudeEvents: inWindow, hasMaterial };
}
