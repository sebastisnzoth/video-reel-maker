# ReelForge Studio — Video Reel Maker

Estudio web de producción para crear, editar y exportar **reels verticales (9:16), cuadrados (1:1) y horizontales (16:9)** directamente desde el navegador, con persistencia local inmediata y sincronización full-stack en **Neon Serverless Postgres**.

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
  - Estudio **Foto a Video** en el Home y dentro del editor (*Medios*): sube una foto local (se comprime automáticamente a JPEG `<= 1280px`), pégala con `Ctrl+V` o introduce una URL pública HTTPS, elige prompt de movimiento, duración (`4s`–`12s`), resolución (`720P`/`1080P`/`1K`/`2K`) y formato (`9:16`, `1:1`, `16:9`, `3:4`, `4:3`).
  - Proxy serverless `/api/agnes/videos` (`api/agnes/videos.ts`) incluido con respaldo en 1 clic (`?action=host-image` vía `agnes-image-2.1-flash`) si Agnes exige una URL HTTPS externa.
- **Exportación real**:
  - Video **WebM HD (1080p)** o **WebM Rápido (720p)** usando `MediaRecorder` + mezcla de audio.
  - Subtítulos **`.SRT`** y **`.VTT`**.
  - Respaldo e importación de proyectos **`.JSON`**.
- **Full-stack con Neon Serverless Postgres (`@neondatabase/serverless`)**:
  - Autenticación propia en `/api/auth` con hash `scrypt` (sal aleatoria) y cookies firmadas `HttpOnly` + `SameSite=Lax`.
  - Proyectos persistidos en `public.reel_projects` vía `/api/projects` con aislamiento estricto por `user_id`.
  - Guardado de medios: **Object Storage compatible con S3** (`api/_lib/s3.ts`, `forcePathStyle: true`, bucket `assets` por defecto, URLs prefirmadas PUT/GET de 1 hora que evitan el límite de 4.5 MB de Vercel) con respaldo automático en `public.media_assets` de Neon (`<= 3 MB`) o Data URI local.
  - Historial de exportaciones en `public.reel_exports`.
  - Esquema idempotente auto-inicializado en la primera petición (también disponible en `db/neon/0001_initial_schema.sql`).
  - **Modo invitado/local automático**: si aún no conectaste `DATABASE_URL` o no iniciaste sesión, la app funciona al 100% usando `localStorage`, y permite migrar los reels locales a tu cuenta con un clic.
- **Productividad**: deshacer/rehacer (`Ctrl+Z` / `Ctrl+Shift+Z`), autoguardado con debounce, zonas seguras de Instagram/TikTok, atajos de teclado (`?`) y diseño responsive.

## Arquitectura

```text
api/
├── _lib/neon.ts     # Cliente Neon Serverless, migración idempotente, scrypt + cookies HMAC
├── _lib/s3.ts       # Cliente S3 compatible (forcePathStyle: true) y URLs prefirmadas PUT/GET
├── auth.ts          # GET sesión, POST ?action=signup|login|logout
├── projects.ts      # CRUD de reel_projects, migración batch y registro en reel_exports
├── media.ts         # Presign/PUT/GET S3 + respaldo binario en Neon media_assets
└── agnes/videos.ts  # Proxy Agnes Video 2.5 + Agnes Image (?action=host-image)
db/neon/
└── 0001_initial_schema.sql
src/
├── components/      # Dashboard, EditorStudio, LeftPanel, RightInspector, Timeline, PreviewStage, Modals
├── constants/       # Presets visuales/audio y plantillas listas para editar
├── context/         # AuthContext (/api/auth)
├── lib/             # Motor de canvas, exportador WebM, Web Audio synth, timeline, SRT/VTT, cliente Neon
├── types/           # Tipos TypeScript y validación Zod
└── test/            # Pruebas unitarias y de integración con Vitest + Testing Library
```

## Desarrollo local

```bash
npm install
npm run dev
```

### Scripts disponibles

| Comando | Descripción |
| :--- | :--- |
| `npm run dev` | Servidor de desarrollo Vite + endpoints `/api/*` en `http://0.0.0.0:5173` |
| `npm run typecheck` | Verificación estricta de TypeScript (`tsc -b --noEmit`) |
| `npm run lint` | Análisis estático con ESLint 9 |
| `npm test` | Suite de pruebas con Vitest |
| `npm run test:coverage` | Cobertura de código con V8 |
| `npm run build` | Compilación de producción (`dist/`) |
| `npm run preview` | Previsualización del build de producción |

## Configuración de Neon Postgres y Storage S3

1. Crea una base gratuita en [Neon](https://console.neon.tech) — o añade la integración **Neon** desde el **Marketplace** de tu proyecto en Vercel (esto inyecta `DATABASE_URL` automáticamente).
2. En **Vercel → Settings → Environment Variables** (o `.env.local` en local), confirma:

```env
DATABASE_URL=postgres://usuario:password@ep-tu-proyecto.us-east-2.aws.neon.tech/neondb?sslmode=require
SESSION_SECRET=tu-clave-secreta-larga-aleatoria

# Opcional: bucket compatible con S3 (forcePathStyle: true) para fotos/videos originales
AWS_ACCESS_KEY_ID=tu-access-key
AWS_SECRET_ACCESS_KEY=tu-secret-key
AWS_REGION=us-east-1
AWS_ENDPOINT_URL_S3=https://tu-endpoint-s3
S3_BUCKET=assets
```

3. Las tablas se crean automáticamente en el primer arranque de la API (o puedes ejecutar manualmente `db/neon/0001_initial_schema.sql` en el SQL Editor de Neon).

> Nunca subas `.env.local` ni `DATABASE_URL` al repositorio.

## CI

El flujo `.github/workflows/ci.yml` ejecuta automáticamente `lint`, `typecheck`, `test` y `build` en cada push y pull request.
