// @vitest-environment jsdom

import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoadingAnnouncerProvider } from "@/components/shell/loading-announcer/loading-announcer";
import {
  ANNOUNCE_LOADING_AFTER_MS,
  LOADING_ANNOUNCEMENT,
} from "@/components/shell/loading-announcer/loading-announcer.definition";
import { BulkIssueSkeleton } from "./skeleton";

afterEach(() => vi.useRealTimers());

describe("BulkIssueSkeleton", () => {
  it("未確定の欄を読み上げさせない", () => {
    const { container } = render(<BulkIssueSkeleton />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });

  it("読み込みが長引くと知らせる", () => {
    vi.useFakeTimers();
    render(
      <LoadingAnnouncerProvider>
        <BulkIssueSkeleton />
      </LoadingAnnouncerProvider>,
    );
    act(() => vi.advanceTimersByTime(ANNOUNCE_LOADING_AFTER_MS));
    expect(screen.getByRole("status")).toHaveTextContent(LOADING_ANNOUNCEMENT.LOADING);
  });
});
