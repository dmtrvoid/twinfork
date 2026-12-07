// An error boundary: what is drawn under it may throw, and only its place on the screen is lost. The
// fallback gets the error and `reload`, which draws the children anew (they are mounted afresh, so
// their own state starts over). The only class component of the portal: React has no hook for this.
import { Component, Fragment, type ReactNode } from "react";

interface Props {
  fallback: (error: Error, reload: () => void) => ReactNode;
  children: ReactNode;
}

interface State {
  error: Error | null;
  /** Counts the reloads: a new key mounts the children afresh. */
  epoch: number;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, epoch: 0 };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  reload = () => this.setState((s) => ({ error: null, epoch: s.epoch + 1 }));

  render() {
    const { error, epoch } = this.state;
    if (error) return this.props.fallback(error, this.reload);
    return <Fragment key={epoch}>{this.props.children}</Fragment>;
  }
}
