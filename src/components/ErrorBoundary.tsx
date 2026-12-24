import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application ErrorBoundary caught an error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen flex items-center justify-center p-6"
          style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
        >
          <div
            className="max-w-lg w-full rounded-xl p-8 text-center border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <h1 className="text-3xl font-bold mb-4">משהו השתבש ברגע זה</h1>
            <p className="text-xl mb-8" style={{ color: 'var(--text-secondary)' }}>
              אל דאגה, השיחות שנשמרו עדיין בטוחות כאן. נסו לרענן את העמוד.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-8 py-4 rounded-xl text-xl font-semibold cursor-pointer transition-colors"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-primary-text)',
              }}
            >
              טעינה מחדש של העמוד
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
