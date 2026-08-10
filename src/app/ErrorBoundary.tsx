/**
 * Error boundary — a thrown render error used to white-screen the whole app.
 *
 * This one keeps the shell alive, states what happened in plain words, and
 * offers the two recoveries that actually work: go back to the helm, or reload.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '../components/ui/primitives';
import { messagesFor, resolveLocale } from '../i18n';
import { navigate } from './router';

interface Props {
  children: ReactNode;
  /** Changing this resets the boundary — used to recover on navigation. */
  resetKey?: string;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidUpdate(prev: Props) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Keep the stack in the console for field reports; no telemetry leaves the device.
    console.error('VoltHelm screen error', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    // Read the catalogue directly: a boundary must not depend on a hook that
    // may itself be part of what just failed.
    const m = messagesFor(resolveLocale('auto'));

    return (
      <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-6 py-10">
        <div className="panel p-6">
          <p className="legend">{m.error.eyebrow}</p>
          <h1 className="mt-2 text-screen font-semibold">{m.error.title}</h1>
          <p className="mt-2 text-meta leading-relaxed text-muted">{m.error.body}</p>
          <pre className="mt-3 max-h-32 overflow-auto rounded-well bg-panel2 p-3 font-mono text-legend normal-case text-muted">
            {error.message}
          </pre>
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <Button
              variant="secondary"
              onClick={() => {
                this.setState({ error: null });
                navigate({ name: 'helm' });
              }}
            >
              {m.error.backToHelm}
            </Button>
            <Button onClick={() => location.reload()}>{m.error.reload}</Button>
          </div>
        </div>
      </div>
    );
  }
}
