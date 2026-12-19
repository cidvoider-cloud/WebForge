import { RotateCcw } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";

export interface IslandErrorBoundaryProps {
  children: ReactNode;
  name: string;
  compact?: boolean;
  onReset?: () => void;
}

interface IslandErrorBoundaryState {
  hasError: boolean;
}

export class IslandErrorBoundary extends Component<
  IslandErrorBoundaryProps,
  IslandErrorBoundaryState
> {
  state: IslandErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): IslandErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[WebForge:${this.props.name}] Render error recovered:`, error, info);
  }

  private handleReset = () => {
    this.setState({ hasError: false });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.props.compact) {
      return (
        <div
          className="inline-flex h-8 items-center gap-2 rounded-full bg-white px-3 text-xs text-slate-700 ring-1 ring-slate-900/12 dark:bg-zinc-900 dark:text-zinc-200 dark:ring-white/10"
          role="alert"
        >
          <span>{this.props.name} paused</span>
          <button
            className="inline-flex h-6 items-center gap-1 rounded-full bg-zinc-900 px-2.5 text-[11px] font-medium text-white outline-hidden transition-colors duration-150 hover:bg-zinc-800 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
            onClick={this.handleReset}
            type="button"
          >
            <RotateCcw aria-hidden="true" className="size-3" strokeWidth={2} />
            <span>Reload</span>
          </button>
        </div>
      );
    }

    return (
      <div
        className="flex w-full items-center justify-between gap-3 rounded-2xl bg-white px-3.5 py-2.5 text-xs text-slate-700 ring-1 ring-slate-900/12 dark:bg-zinc-900 dark:text-zinc-200 dark:ring-white/10"
        role="alert"
      >
        <span className="truncate font-medium">
          {this.props.name} hit an unexpected error.
        </span>
        <button
          className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-zinc-900 px-3 text-xs font-medium text-white outline-hidden transition-colors duration-150 hover:bg-zinc-800 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
          onClick={this.handleReset}
          type="button"
        >
          <RotateCcw aria-hidden="true" className="size-3" strokeWidth={2} />
          <span>Reload</span>
        </button>
      </div>
    );
  }
}
