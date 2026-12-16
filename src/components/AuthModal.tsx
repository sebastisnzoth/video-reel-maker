import { useState, type FormEvent } from 'react';
import { Cloud, CloudOff, Loader2, LogOut, UploadCloud, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface AuthModalProps {
  open: boolean;
  localCount: number;
  onClose: () => void;
  onSyncLocalToCloud: () => Promise<void>;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

type AuthMode = 'login' | 'signup';

export function AuthModal({
  open,
  localCount,
  onClose,
  onSyncLocalToCloud,
  onNotify,
}: AuthModalProps) {
  const { user, isConfigured, host, signInWithPassword, signUpWithPassword, signOut } = useAuth();
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await signInWithPassword(email, password);
        onNotify('success', 'Sesión iniciada en Neon Postgres.');
        onClose();
      } else {
        await signUpWithPassword(email, password, displayName);
        onNotify('success', '¡Cuenta creada y sincronizada con Neon Postgres!');
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo completar la operación.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      await onSyncLocalToCloud();
    } finally {
      setSyncing(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    onNotify('info', 'Sesión cerrada. Volviste al modo local.');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                isConfigured
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'bg-amber-500/15 text-amber-400'
              }`}
            >
              {isConfigured ? <Cloud className="h-4.5 w-4.5" /> : <CloudOff className="h-4.5 w-4.5" />}
            </div>
            <div>
              <h2 id="auth-modal-title" className="text-base font-bold text-white">
                {user ? 'Tu cuenta en Neon' : 'Neon Postgres'}
              </h2>
              <p className="text-xs text-zinc-400">
                {isConfigured
                  ? `Conectado a ${host || 'Neon Serverless'}`
                  : 'Modo local activo (sin DATABASE_URL)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal de cuenta"
            className="rounded-lg p-2 text-zinc-400 transition hover:bg-zinc-900 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6">
          {!isConfigured ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-100">
                La app funciona completamente en <strong>modo local</strong> usando el almacenamiento del navegador. Para habilitar cuentas, proyectos sincronizados y guardado de fotos en <strong>Neon Postgres</strong>:
              </div>
              <ol className="list-inside list-decimal space-y-2 text-xs text-zinc-300">
                <li>
                  Crea una base gratuita en <strong className="text-emerald-300">console.neon.tech</strong> o añade la integración <strong>Neon</strong> desde el Marketplace de tu proyecto en Vercel.
                </li>
                <li>
                  Configura <code className="rounded bg-zinc-900 px-1.5 py-0.5 text-emerald-300">DATABASE_URL</code> (y opcionalmente <code className="rounded bg-zinc-900 px-1.5 py-0.5 text-violet-300">SESSION_SECRET</code>) en las variables de entorno de Vercel o en tu <code className="rounded bg-zinc-900 px-1.5 py-0.5 text-zinc-200">.env.local</code>.
                </li>
                <li>
                  Las tablas (<code className="rounded bg-zinc-900 px-1 py-0.5 text-violet-300">users</code>, <code className="rounded bg-zinc-900 px-1 py-0.5 text-violet-300">reel_projects</code>, <code className="rounded bg-zinc-900 px-1 py-0.5 text-violet-300">reel_exports</code>, <code className="rounded bg-zinc-900 px-1 py-0.5 text-violet-300">media_assets</code>) se crean automáticamente al conectar, o puedes ejecutar <code className="rounded bg-zinc-900 px-1 py-0.5 text-violet-300">db/neon/0001_initial_schema.sql</code>.
                </li>
              </ol>
              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-xl bg-zinc-800 py-2.5 text-sm font-semibold text-white transition hover:bg-zinc-700"
              >
                Seguir en modo local
              </button>
            </div>
          ) : user ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
                <p className="text-xs text-zinc-400">Sesión activa como</p>
                <p className="mt-1 truncate text-sm font-semibold text-white">{user.email}</p>
                <p className="mt-2 text-xs text-emerald-400">
                  ● Sincronización automática con Neon Postgres activa
                </p>
              </div>

              {localCount > 0 && (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void handleSync()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-violet-500/40 bg-violet-500/10 py-2.5 text-sm font-semibold text-violet-200 transition hover:bg-violet-500/20 disabled:opacity-50"
                >
                  {syncing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <UploadCloud className="h-4 w-4" />
                  )}
                  Migrar {localCount} reel{localCount === 1 ? '' : 's'} local{localCount === 1 ? '' : 'es'} a Neon
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 py-2.5 text-sm font-medium text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
              >
                <LogOut className="h-4 w-4" />
                Cerrar sesión
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 rounded-xl bg-zinc-900 p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrorMsg(null);
                  }}
                  className={`rounded-lg py-2 transition ${
                    mode === 'login' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Iniciar sesión
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setErrorMsg(null);
                  }}
                  className={`rounded-lg py-2 transition ${
                    mode === 'signup' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Crear cuenta
                </button>
              </div>

              {mode === 'signup' && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">Nombre</label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Tu nombre o estudio"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-white outline-none transition focus:border-violet-500"
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">Correo</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-white outline-none transition focus:border-violet-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-zinc-300">Contraseña</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-white outline-none transition focus:border-violet-500"
                />
              </div>

              {errorMsg && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {mode === 'login' ? 'Entrar' : 'Registrarme'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
