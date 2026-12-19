import { Component, type ErrorInfo, type ReactNode } from "react";

type StoryErrorBoundaryProps = {
  children: ReactNode;
};

type StoryErrorBoundaryState = {
  message: string | null;
};

/**
 * この境界まで届いた story の例外を、文言付きのパネルで表示する。
 *
 * @remarks
 * 例外の文言と `data-story-error` を画面に残し、console にも記録します。
 * story を切り替えるときは、前の例外を持ち越さないよう decorator が `key` を変えます。
 */
export class StoryErrorBoundary extends Component<
  StoryErrorBoundaryProps,
  StoryErrorBoundaryState
> {
  override state: StoryErrorBoundaryState = { message: null };

  static getDerivedStateFromError(error: unknown): StoryErrorBoundaryState {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error("[story-error]", error, info.componentStack);
  }

  override render(): ReactNode {
    const { message } = this.state;

    if (message === null) {
      return this.props.children;
    }

    return (
      <div
        className="flex flex-col gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm"
        data-story-error=""
        role="alert"
      >
        <strong className="text-destructive">この story は最後まで描けませんでした</strong>
        <p className="text-muted-foreground">
          カタログには server がないため、Server Action を押すとその先の読み込みで落ちます。
          画面としての動きは、起動したアプリで確かめてください。
        </p>
        <code className="whitespace-pre-wrap break-all text-muted-foreground text-xs">
          {message}
        </code>
      </div>
    );
  }
}
