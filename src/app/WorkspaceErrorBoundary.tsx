import { Component, type ReactNode } from 'react';

type Props = { children: ReactNode; resetKey?: string };

export class WorkspaceErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }

  componentDidUpdate(previous: Props) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <section className="page-content" role="alert">
      <h1>This page could not load</h1>
      <p className="muted">Try opening the page again.</p>
      <button type="button" className="secondary-button mt-4" onClick={() => this.setState({ failed: false })}>Retry page</button>
    </section>;
  }
}
