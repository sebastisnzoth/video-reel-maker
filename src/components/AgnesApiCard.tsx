import { useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldAlert,
  Trash2,
  Wifi,
} from 'lucide-react';
import {
  clearAgnesConfig,
  DEFAULT_AGNES_BASE_URL,
  DEFAULT_AGNES_VIDEO_MODEL,
  loadAgnesConfig,
  maskApiKey,
  saveAgnesConfig,
  testAgnesConnection,
  type AgnesConfig,
} from '../lib/agnesConfig';

interface AgnesApiCardProps {
  onConfigChange?: (config: AgnesConfig | null) => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export function AgnesApiCard({ onConfigChange, onNotify }: AgnesApiCardProps) {
  const [savedConfig, setSavedConfig] = useState<AgnesConfig | null>(() => loadAgnesConfig());
  const [apiKeyInput, setApiKeyInput] = useState(() => loadAgnesConfig()?.apiKey ?? '');
  const [baseUrlInput, setBaseUrlInput] = useState(
    () => loadAgnesConfig()?.baseUrl ?? DEFAULT_AGNES_BASE_URL,
  );
  const [videoModelInput, setVideoModelInput] = useState(
    () => loadAgnesConfig()?.videoModel ?? DEFAULT_AGNES_VIDEO_MODEL,
  );
  const [showKey, setShowKey] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setTestFeedback(null);

    if (!apiKeyInput.trim()) {
      setFormError('Pega tu API key de Agnes AI antes de guardar.');
      return;
    }

    try {
      const saved = saveAgnesConfig({
        apiKey: apiKeyInput,
        baseUrl: baseUrlInput,
        videoModel: videoModelInput,
      });
      setSavedConfig(saved);
      setApiKeyInput(saved.apiKey);
      setBaseUrlInput(saved.baseUrl);
      setVideoModelInput(saved.videoModel);
      onConfigChange?.(saved);
      onNotify('success', 'API key de Agnes guardada localmente en este navegador.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo guardar la configuración.';
      setFormError(msg);
      onNotify('error', msg);
    }
  };

  const handleClear = () => {
    clearAgnesConfig();
    setSavedConfig(null);
    setApiKeyInput('');
    setBaseUrlInput(DEFAULT_AGNES_BASE_URL);
    setVideoModelInput(DEFAULT_AGNES_VIDEO_MODEL);
    setShowKey(false);
    setFormError(null);
    setTestFeedback(null);
    onConfigChange?.(null);
    onNotify('info', 'API key de Agnes eliminada del navegador.');
  };

  const handleTest = async () => {
    setFormError(null);
    setTestFeedback(null);
    if (!apiKeyInput.trim()) {
      setFormError('Ingresa tu API key antes de probar la conexión.');
      return;
    }
    setTesting(true);
    try {
      const result = await testAgnesConnection({
        apiKey: apiKeyInput,
        baseUrl: baseUrlInput,
      });
      setTestFeedback(result);
    } finally {
      setTesting(false);
    }
  };

  return (
    <section
      id="agnes-api-section"
      aria-labelledby="agnes-api-title"
      className="rounded-2xl border border-zinc-800 bg-zinc-900/65 p-5 backdrop-blur sm:p-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500/20 to-violet-500/20 text-fuchsia-300 ring-1 ring-fuchsia-500/30">
            <KeyRound className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="agnes-api-title" className="font-display text-base font-bold text-white">
                API de Agnes AI
              </h2>
              <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200">
                Opcional · API paga (no requerida)
              </span>
              {savedConfig ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                  <Check className="h-3 w-3" />
                  Configurada ({maskApiKey(savedConfig.apiKey)})
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full border border-zinc-700 bg-zinc-800/80 px-2.5 py-0.5 text-[11px] font-medium text-zinc-400">
                  Sin configurar
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Guarda tu clave de Agnes AI para generación de video/imagen ({DEFAULT_AGNES_VIDEO_MODEL}).
            </p>
          </div>
        </div>

        <a
          href="https://wiki.agnes-ai.com/en/docs/agnes-video-25"
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-1.5 text-[11px] font-semibold text-zinc-300 transition hover:border-zinc-600 hover:text-white sm:self-center"
        >
          Docs Agnes
          <ExternalLink className="h-3 w-3" />
        </a>
      </div>

      <form onSubmit={handleSave} className="mt-4 space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <label htmlFor="agnes-api-key-input" className="sr-only">
              API Key de Agnes AI
            </label>
            <input
              id="agnes-api-key-input"
              type={showKey ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              value={apiKeyInput}
              onChange={(e) => {
                setApiKeyInput(e.target.value);
                setFormError(null);
              }}
              placeholder="Pega aquí tu AGNES_API_KEY"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 pl-3.5 pr-11 text-sm text-white placeholder:text-zinc-500 outline-none transition focus:border-fuchsia-500"
            />
            <button
              type="button"
              onClick={() => setShowKey((prev) => !prev)}
              aria-label={showKey ? 'Ocultar API key de Agnes' : 'Mostrar API key de Agnes'}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
            >
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="submit"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-violet-600/20 transition hover:brightness-110 sm:flex-none"
            >
              <Check className="h-3.5 w-3.5" />
              Guardar
            </button>

            <button
              type="button"
              disabled={testing}
              onClick={() => void handleTest()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 py-2.5 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-50"
            >
              {testing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wifi className="h-3.5 w-3.5 text-fuchsia-300" />
              )}
              Probar
            </button>

            {savedConfig && (
              <button
                type="button"
                onClick={handleClear}
                title="Eliminar API key de Agnes"
                aria-label="Eliminar API key de Agnes"
                className="inline-flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 p-2.5 text-zinc-400 transition hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-300"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowAdvanced((prev) => !prev)}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 transition hover:text-zinc-200"
        >
          {showAdvanced ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
          Configuración avanzada (Base URL y modelo)
        </button>

        {showAdvanced && (
          <div className="grid gap-3 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="agnes-base-url-input"
                className="mb-1 block text-[11px] font-medium text-zinc-300"
              >
                Base URL
              </label>
              <input
                id="agnes-base-url-input"
                type="url"
                value={baseUrlInput}
                onChange={(e) => setBaseUrlInput(e.target.value)}
                placeholder={DEFAULT_AGNES_BASE_URL}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-fuchsia-500"
              />
            </div>
            <div>
              <label
                htmlFor="agnes-model-input"
                className="mb-1 block text-[11px] font-medium text-zinc-300"
              >
                Modelo de video
              </label>
              <input
                id="agnes-model-input"
                type="text"
                value={videoModelInput}
                onChange={(e) => setVideoModelInput(e.target.value)}
                placeholder={DEFAULT_AGNES_VIDEO_MODEL}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-fuchsia-500"
              />
            </div>
          </div>
        )}

        {formError && (
          <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {formError}
          </p>
        )}

        {testFeedback && (
          <p
            role="status"
            className={`rounded-lg border px-3 py-2 text-xs ${
              testFeedback.ok
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
            }`}
          >
            {testFeedback.message}
          </p>
        )}

        <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-zinc-500">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400/80" />
          <span>
            Se guarda solo en el almacenamiento local de tu navegador (no se sube a Git ni a Neon). Para uso público multiusuario, conviene mover la clave a la variable <code className="text-zinc-300">AGNES_API_KEY</code> en el servidor.
          </span>
        </p>
      </form>
    </section>
  );
}
