import type { ComponentProps } from "react";

import { cn } from "@/components/cn";

import {
  ACTION_BAR_POSITION,
  ACTION_BAR_POSITION_CLASS,
  type ActionBarPosition,
} from "./action-bar.definition";

/** `ActionBar` の props。 */
export type ActionBarProps = Omit<ComponentProps<"div">, "children"> & {
  /**
   * 操作を出す位置。既定は本文の流れの中。
   *
   * @defaultValue {@link ACTION_BAR_POSITION.INLINE}
   */
  position?: ActionBarPosition;
  /** 並べる操作。 */
  children: ComponentProps<"div">["children"];
};

/**
 * 位置と重なり順だけを持ち、中身が何であるかを知らない操作の器。
 *
 * @see Storybook `Container/ActionBar`
 */
export function ActionBar({
  className,
  position = ACTION_BAR_POSITION.INLINE,
  children,
  ...props
}: ActionBarProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-3",
        ACTION_BAR_POSITION_CLASS[position],
        className,
      )}
      data-position={position}
      data-slot="action-bar"
      {...props}
    >
      {children}
    </div>
  );
}
