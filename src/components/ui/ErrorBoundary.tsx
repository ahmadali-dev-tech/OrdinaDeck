import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface Props {
  children: ReactNode;
}
interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || "Something went wrong." };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Structured error log (ready to forward to Sentry / Logtail if configured)
    console.error(
      JSON.stringify({
        level: "error",
        source: "ErrorBoundary",
        message: error?.message,
        componentStack: info?.componentStack?.slice(0, 600),
        timestamp: new Date().toISOString(),
      }),
    );
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg px-4 text-fg">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-surface p-6 text-center shadow-lg">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-danger/10 text-danger">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="font-display text-lg font-bold">Something went wrong</h1>
          <p className="text-sm text-subtle">{this.state.message}</p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-medium text-primary-fg transition hover:opacity-90"
            >
              <RotateCcw className="h-4 w-4" />Reload page
            </button>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: "" });
                window.location.href = "/";
              }}
              className="inline-flex h-9 items-center rounded-xl border border-border bg-surface px-4 text-sm font-medium text-fg transition hover:bg-muted"
            >
              Go home
            </button>
          </div>
        </div>
      </div>
    );
  }
}
