import { Component, type ReactNode } from 'react'

/** Keeps a mistake in one screen from taking down the rest. Give it a key to start over. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="page">
        <p className="empty error" role="alert">This screen stopped working. Open another one, or reload the page.</p>
      </div>
    )
  }
}
