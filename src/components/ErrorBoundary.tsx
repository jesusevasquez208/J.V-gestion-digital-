import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let readable = error.message || 'Ocurrió un error inesperado.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; path?: string };
      if (parsed?.error) {
        readable = `Error de sincronización${parsed.path ? ` (${parsed.path})` : ''}: ${parsed.error}`;
      }
    } catch {
      // Mensaje normal no JSON
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--surface-canvas)] text-[var(--text-primary)]">
        <div className="w-full max-w-md rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--accent-red-soft)] text-[var(--accent-red)]">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold mb-2">Algo salió mal</h1>
          <p className="text-sm text-[var(--text-secondary)] mb-6 leading-relaxed">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent-emerald)] px-5 py-2.5 text-sm font-semibold text-white dark:text-[#090E14] transition-opacity hover:opacity-90 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            Recargar aplicación
          </button>
        </div>
      </div>
    );
  }
}
