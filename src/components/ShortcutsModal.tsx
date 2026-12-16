import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: ['Espacio'], action: 'Reproducir / pausar vista previa' },
  { keys: ['Ctrl', 'Z'], action: 'Deshacer último cambio' },
  { keys: ['Ctrl', 'Shift', 'Z'], action: 'Rehacer cambio' },
  { keys: ['Ctrl', 'S'], action: 'Guardar proyecto ahora' },
  { keys: ['←'], action: 'Ir a la escena anterior' },
  { keys: ['→'], action: 'Ir a la siguiente escena' },
  { keys: ['?'], action: 'Abrir / cerrar esta guía' },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Keyboard className="h-4.5 w-4.5 text-violet-400" />
            <h2 id="shortcuts-title" className="text-base font-bold text-white">
              Atajos de teclado
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar atajos"
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-900 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ul className="divide-y divide-zinc-800/80 px-6 py-2">
          {SHORTCUTS.map((item) => (
            <li key={item.action} className="flex items-center justify-between py-3 text-sm">
              <span className="text-zinc-300">{item.action}</span>
              <div className="flex items-center gap-1">
                {item.keys.map((k) => (
                  <kbd
                    key={k}
                    className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] font-semibold text-zinc-200"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
