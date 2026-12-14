import React from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

const CHUNK_RELOAD_KEY = 'ga_core_chunk_reload_at';

function isChunkLoadError(error) {
  const message = String(error?.message || error || '');
  return (
    message.includes('Failed to fetch dynamically imported module') ||
    message.includes('Importing a module script failed') ||
    message.includes('ChunkLoadError') ||
    message.includes('Loading chunk') ||
    message.includes('error loading dynamically imported module')
  );
}

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      isChunkError: false,
    };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      error,
      isChunkError: isChunkLoadError(error),
    };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Uncaught UI error:', error, errorInfo);

    if (isChunkLoadError(error)) {
      try {
        const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || 0);
        const now = Date.now();
        if (!lastReload || now - lastReload > 15000) {
          sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
          window.location.reload();
        }
      } catch {
        // Ignore storage errors and render fallback UI
      }
    }
  }

  handleReload = () => {
    try {
      sessionStorage.removeItem(CHUNK_RELOAD_KEY);
    } catch {
      // Ignore storage errors
    }
    window.location.reload();
  };

  handleGoHome = () => {
    this.setState({ hasError: false, error: null, isChunkError: false });
    window.location.assign('/');
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { error, isChunkError } = this.state;

    return (
      <div className="min-h-screen w-full flex items-center justify-center p-6 bg-[var(--background)] text-[var(--foreground)]">
        <div className="w-full max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 shadow-sm text-center">
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border)] bg-amber-500/10">
            <AlertTriangle className="h-7 w-7 text-amber-600" />
          </div>

          <div className="inline-flex items-center rounded-full border border-amber-500/20 bg-amber-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-amber-600 mb-3">
            {isChunkError ? 'Pembaruan Aplikasi' : 'Error 500'}
          </div>

          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--foreground)]">
            {isChunkError
              ? 'Versi Terbaru Tersedia'
              : 'Halaman Mengalami Kendala'}
          </h1>

          <p className="mt-2.5 text-sm leading-relaxed text-[var(--muted-foreground)]">
            {isChunkError
              ? 'Sistem baru saja diperbarui di server sehingga berkas halaman lama perlu dimuat ulang.'
              : 'Terjadi kesalahan saat menampilkan halaman ini. Silakan muat ulang halaman atau kembali ke Dashboard.'}
          </p>

          {error?.message && (
            <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--muted)]/40 px-3.5 py-2.5 text-left text-xs font-mono text-[var(--muted-foreground)] break-words">
              {error.message}
            </div>
          )}

          <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 transition-opacity cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              Muat Ulang Halaman
            </button>

            <button
              type="button"
              onClick={this.handleGoHome}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-2.5 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--muted)] transition-colors cursor-pointer"
            >
              <Home className="h-4 w-4" />
              Ke Dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }
}
