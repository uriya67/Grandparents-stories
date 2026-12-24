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
    if (!this.state.hasError) return this.props.children;
    return (
      <main className="on-cloth flex min-h-dvh flex-col justify-center gap-8 bg-cloth px-6 text-on-cloth">
        <div className="mx-auto w-full max-w-xl space-y-8">
          <h1 className="font-cover text-5xl">צריך לפתוח את העמוד מחדש</h1>
          <p className="text-2xl text-on-cloth-soft">השיחות שכבר נשמרו נמצאות כאן.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-24 w-full rounded-2xl bg-thread px-6 text-3xl font-bold text-on-thread hover:bg-thread-press"
          >
            לפתוח מחדש
          </button>
        </div>
      </main>
    );
  }
}
