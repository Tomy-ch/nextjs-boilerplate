import Image, { type ImageProps } from "next/image";

import { cn } from "@/components/cn";
import { Skeleton } from "../../status/skeleton/skeleton";
import {
  MEDIA_IMAGE_ASPECT_RATIO,
  MEDIA_IMAGE_ASPECT_RATIO_CLASS,
  MEDIA_IMAGE_PRIORITY,
  type MediaImageAspectRatio,
  type MediaImagePriority,
} from "./media-image.definition";

/** `MediaImage` の props。`blurDataURL` は明示時だけ `placeholder="blur"` と組み合わせて使う。 */
export type MediaImageProps = Omit<
  ImageProps,
  "className" | "fill" | "loader" | "onError" | "onLoad" | "preload" | "priority" | "src"
> & {
  /**
   * レイアウトシフトを防ぐ wrapper の比率。
   *
   * @defaultValue `MEDIA_IMAGE_ASPECT_RATIO.STANDARD`
   */
  aspectRatio?: MediaImageAspectRatio;
  /** wrapper に追加する class 名。 */
  className?: string;
  /**
   * 代替画像の代替テキスト。既定は空文字で、装飾として扱われる。
   *
   * @defaultValue `""`
   */
  fallbackAlt?: string;
  /**
   * `src` が無いときに表示する画像。これも無ければ何も描画しない。
   *
   * **最適化を通さないため、リポジトリ内の静的アセットを渡すこと。** 外部由来の URL を渡すと、
   * 最適化の経路が持つ検査（SVG の拒否など）を通らずに描画される。
   */
  fallbackSrc?: ImageProps["src"];
  /** 実画像に追加する class 名。 */
  imageClassName?: string;
  /**
   * CSS Skeleton を表示するか。LCP 候補では既定で無効になる。
   *
   * @defaultValue `priority !== MEDIA_IMAGE_PRIORITY.PRELOAD`
   */
  showSkeleton?: boolean;
  /**
   * 読み込みの優先度。既定は `lazy`。
   *
   * @defaultValue `MEDIA_IMAGE_PRIORITY.LAZY`
   */
  priority?: MediaImagePriority;
  /** 表示する画像。未設定なら `fallbackSrc` を表示する。 */
  src: ImageProps["src"] | null;
};

/**
 * `next/image` と CSS Skeleton を合成する、SSR first のメディア表示 component。
 *
 * @remarks
 * 既定は CSS Skeleton を実画像の下に置き、画像が描画されるまで形状だけを表示する。LCP 候補は
 * `priority` に `preload` を指定して Skeleton を省略する。`placeholder="blur"` と `blurDataURL` は
 * API として透過するが、既定にはしない。
 *
 * 読み込み失敗時の切替と、`imagePath` からの URL の組み立ては持たない。
 *
 * `src` に `null` を渡すと `fallbackSrc` の画像へ差し替わる。差し替える画像は呼び出し元が決め、
 * この component は既定のパスを持たない。どちらも無ければ枠ごと描画しない。
 *
 * @see Storybook `Display/MediaImage`
 */
export function MediaImage({
  alt,
  aspectRatio = MEDIA_IMAGE_ASPECT_RATIO.STANDARD,
  className,
  fallbackAlt = "",
  fallbackSrc,
  imageClassName,
  priority = MEDIA_IMAGE_PRIORITY.LAZY,
  showSkeleton = priority !== MEDIA_IMAGE_PRIORITY.PRELOAD,
  sizes = "100vw",
  src,
  ...props
}: MediaImageProps) {
  const resolved = src ?? fallbackSrc;
  const isFallback = src === null || src === undefined;

  if (resolved === undefined) {
    return null;
  }

  return (
    <div
      className={cn(
        "relative overflow-hidden bg-muted",
        MEDIA_IMAGE_ASPECT_RATIO_CLASS[aspectRatio],
        className,
      )}
      data-slot="media-image"
    >
      {showSkeleton ? <Skeleton className="absolute inset-0 rounded-none" /> : null}
      <Image
        alt={isFallback ? fallbackAlt : alt}
        className={cn("object-cover", imageClassName)}
        data-slot="media-image-image"
        fill
        preload={priority === MEDIA_IMAGE_PRIORITY.PRELOAD}
        sizes={sizes}
        src={resolved}
        // 代替画像は同梱の静的アセットで、最適化を通さない（`fallbackSrc` の doc）。
        unoptimized={isFallback}
        {...props}
      />
    </div>
  );
}
