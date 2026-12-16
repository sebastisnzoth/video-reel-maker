# ReelForge Studio — Video Reel Maker

Estudio web de producción para crear, editar y exportar **reels verticales (9:16), cuadrados (1:1) y horizontales (16:9)** directamente desde el navegador, con persistencia local inmediata y sincronización full-stack en **Supabase**.

## Características principales

- **Editor de estudio WYSIWYG**: lienzo `<canvas>` 2D de alta resolución compartido entre vista previa, miniaturas y exportación final.
- **Línea de tiempo interactiva**: scrubber en vivo, reordenamiento de escenas (arrastrar o botones), duplicar/eliminar/añadir escenas y control de duración individual.
- **Generador de guion sin API keys**:
  - *Desde una idea*: arma secuencias completas (gancho, problema, claves, prueba y CTA) según tono y audiencia.
  - *Pegar guion*: divide frases/párrafos en escenas cronometradas automáticamente.
- **Subtítulos y estilos profesionales**: 5 estilos (*Karaoke Bold*, *Cápsula Glass*, *Editorial*, *Neón Creator*, *Clásico Cine*) con animaciones (*Pop*, *Fundido*, *Deslizar*, *Máquina*) y transiciones entre escenas.
- **Audio integrado sin CORS ni copyright**: 5 pistas sintetizadas en tiempo real con **Web Audio API** (`Pulse Drive`, `Sunset Lo-Fi`, `Bright Creator`, `Glass Horizon`, `Launch Riser`) más subida de pistas propias (`.MP3`, `.WAV`, `.OGG`, `.M4A`).
- **Foto a Video con Agnes AI (`agnes-video-2.5` y `agnes-video-2.5-flash`)**:
  - Configuración directa de `AGNES_API_KEY` en el Home (guardado local en navegador).
  - Estudio **Foto a Video** en el Home y dentro del editor (*Medios*): sube una foto (o pega su URL pública HTTPS), añade opcionalmente un último fotograma (*Inicio → Fin*), elige prompt de movimiento, duración (`4s`–`12s`), resolución (`720P`/`1080P`/`1K`/`2K`) y formato (`9:16`, `1:1`, `16:9`, `3:4`, `4:3`).
  - Proxy serverless `/api/agnes/videos` (`api/agnes/videos.ts`) incluido para evitar bloqueos CORS y permitir usar `AGNES_API_KEY` en el servidor de Vercel.
- **Exportación real**:
  - Video **WebM HD (1080p)** o **WebM Rápido (720p)** usando `MediaRecorder` + mezcla de audio.
  - Subtítulos **`.SRT`** y **`.VTT`**.
  - Respaldo e importación de proyectos **`.JSON`**.
- **Full-stack con Supabase (Auth + Postgres + Storage + RLS)**:
  - Autenticación con correo/contraseña y recuperación de clave.
  - Proyectos persistidos en `public.reel_projects` con políticas estrictas de **Row Level Security**.
  - Subida privada de imágenes/videos/audio al bucket `reel-media` por carpeta de usuario.
  - Historial de exportaciones en `public.reel_exports`.
  - **Modo invitado/local automático**: si aún no configuraste Supabase o no iniciaste sesión, la app funciona al 100% usando `localStorage`, y permite migrar los reels locales a tu cuenta con un clic.
- **Productividad**: deshacer/rehacer (`Ctrl+Z` / `Ctrl+Shift+Z`), autoguardado con debounce, zonas seguras de Instagram/TikTok, atajos de teclado (`?`) y diseño responsive.

## Arquitectura

```text
src/
├── components/      # Dashboard, EditorStudio, LeftPanel, RightInspector, Timeline, PreviewStage, Modals
├── constants/       # Presets visuales/audio y plantillas listas para editar
├── context/         # AuthContext (Supabase Auth)
├── lib/             # Motor de canvas, exportador WebM, Web Audio synth, timeline, SRT/VTT, repositorio
├── types/           # Tipos TypeScript y validación Zod
└── test/            # Pruebas unitarias y de integración con Vitest + Testing Library
supabase/
├── migrations/      # 0001_initial_schema.sql (tablas, triggers, RLS, bucket reel-media)
└── seed.sql
```

## Desarrollo local

```bash
npm install
npm run dev
```

### Scripts disponibles

| Comando | Descripción |
| :--- | :--- |
| `npm run dev` | Servidor de desarrollo Vite en `http://0.0.0.0:5173` |
| `npm run typecheck` | Verificación estricta de TypeScript (`tsc --noEmit`) |
| `npm run lint` | Análisis estático con ESLint 9 |
| `npm test` | Suite de pruebas con Vitest |
| `npm run test:coverage` | Cobertura de código con V8 |
| `npm run build` | Compilación de producción (`dist/`) |
| `npm run preview` | Previsualización del build de producción |

## Configuración de Supabase

1. Crea un proyecto en [Supabase](https://supabase.com).
2. Ejecuta `supabase/migrations/0001_initial_schema.sql` en el SQL Editor (crea `profiles`, `reel_projects`, `reel_exports`, políticas RLS y el bucket `reel-media`).
3. Copia `.env.example` a `.env.local` y completa:

```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-clave-publishable-o-anon
```

> Nunca subas `.env.local` ni claves `service_role` al repositorio.

## Despliegue en Vercel

El repositorio incluye `vercel.json` listo para producción con:
- Build Vite (`npm run build` → `dist`)
- Rewrite SPA para rutas del cliente
- Cabeceras de seguridad (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`)
- Caché inmutable para `/assets/*`

Solo importa el repositorio en Vercel y define `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en **Environment Variables**.

## CI

El flujo `.github/workflows/ci.yml` ejecuta automáticamente `lint`, `typecheck`, `test` y `build` en cada push y pull request.
