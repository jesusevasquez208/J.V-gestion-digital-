import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import type { ToastMessage } from '../types';

interface ToastStackProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-4 right-4 z-[80] flex flex-col gap-2 w-80 max-w-[calc(100vw-2rem)]">
      {toasts.map((t) => {
        const toneClass =
          t.type === 'ok'
            ? 'border-emerald-600/30 bg-emerald-50 text-emerald-900 dark:bg-[#0c241b] dark:text-emerald-200 dark:border-emerald-500/35'
            : t.type === 'er'
              ? 'border-red-600/30 bg-red-50 text-red-900 dark:bg-[#2a1014] dark:text-red-200 dark:border-red-500/35'
              : 'border-blue-600/30 bg-blue-50 text-blue-900 dark:bg-[#0f1f36] dark:text-blue-200 dark:border-blue-500/35';

        const Icon = t.type === 'ok' ? CheckCircle2 : t.type === 'er' ? AlertCircle : Info;

        return (
          <div
            key={t.id}
            className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm shadow-lg ${toneClass}`}
            role="status"
          >
            <Icon className="h-4 w-4 shrink-0 mt-0.5" />
            <span className="flex-1 leading-snug">{t.text}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Cerrar notificación"
              className="opacity-60 hover:opacity-100 shrink-0 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
