import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import 'katex/dist/katex.min.css';
import '@/design/tokens.css';
import { App } from './App';
import { environment } from '@/core/config/environment';
import { revokeAllBlobUrls } from '@/core/storage';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root not found');
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Aether] Application render failed', error, info);
  }

  override render() {
    if (this.state.failed) {
      return (
        <main className="flex h-screen items-center justify-center p-6">
          <div className="max-w-md text-center">
            <h1 className="text-xl font-semibold">Aether encountered an error</h1>
            <p className="mt-2 text-sm opacity-70">
              Reload the app. Your local data should remain available.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-[10px] border px-4 py-2"
            >
              Reload
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

createRoot(rootElement).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);

window.addEventListener('beforeunload', revokeAllBlobUrls);

if ('serviceWorker' in navigator && environment.isProduction) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
