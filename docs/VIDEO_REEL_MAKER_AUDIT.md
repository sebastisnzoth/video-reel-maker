# Auditoría Técnica — DILLINGHER Video Reel Maker

**Repositorio:** `sebastisnzoth/video-reel-maker`  
**Rama:** `arena/615e7ad3-video-reel-maker`  
**PR:** #2 (`https://github.com/sebastisnzoth/video-reel-maker/pull/2`)  
**Destino:** `main` (abierto, **sin merge**)  
**Producción:** sin cambios (`https://video-reel-maker-ecru.vercel.app`)  
**Presupuesto / coste operativo agregado:** **USD 0**  
**Fecha de auditoría:** 2026-12-16

---

## 1. Archivos revisados

| Archivo | Área auditada |
| --- | --- |
| `src/lib/audioAnalyzer.ts` | Decodificación PCM local, envolvente RMS, detección de BPM/golpes (incluye masters rock comprimidos), selección de tramo más intenso y cortes sincronizados exactos. |
| `src/lib/audioEngine.ts` | Reproducción en preview con `trimStartMs`, bloqueo de `playbackRate = 1` / `preservesPitch = true`, manejo de `loadedmetadata`, loop manual y limpieza de listeners. |
| `src/lib/videoExporter.ts` | `computeAudioTrimBounds`, `formatFfmpegTimestamp`, `detectExtensionFromMime`, detección MP4 H.264 / fallback WebM HD, `AudioContext.resume()`, `MediaRecorder` y comando FFmpeg local. |
| `src/lib/canvasRenderer.ts` | Encuadre `cover` con sesgo superior para rostros (`0.28`), Ken Burns uniforme (sin deformación), transiciones, `includeSubtitles` (versión limpia vs subtitulada), contorno oscuro en `classic` y `renderCoverPngBlob`. |
| `src/lib/subtitles.ts` | Generación `.SRT` y `.VTT` y numeración secuencial de cues. |
| `src/constants/dillingher.ts` | 4 paletas DILLINGHER, duraciones `12/15/30/60s`, roles de integrantes, asignación de fotos, posicionamiento de subtítulos, preservación de audio (`presetId: 'none'`, `volume: 1`, `fadeOut: false`) y copy + hashtags. |
| `src/components/DillingherStudio.tsx` | Flujo de subida de audio y fotos reales, slider `trimStartMs`, aviso cuando la canción dura menos que el reel, extensiones de audio compatibles con Safari y secuencia de planos. |
| `src/components/ExportModal.tsx` | Indicador de tramo musical exacto, etiqueta honesta MP4 vs WebM, selector `Subtitulado` / `Limpio` para FFmpeg, `warnings[]` visibles y descarga de portada `1080×1920`. |
| `src/components/EditorStudio.tsx` | Bucle de reproducción (`requestAnimationFrame`), autosave y paso de `openExportOnMount`. |
| `src/components/LeftPanel.tsx` | Visualización y reseteo de `trimStartMs` al quitar o cambiar pista personalizada. |
| `src/types/reel.ts` | Esquema Zod (`audioSettingsSchema.trimStartMs`). |
| `src/lib/repository.ts` | Persistencia local y sanitización de `blob:` al sincronizar con Neon Postgres. |
| `package.json` | Verificación de dependencias, ausencia de servicios pagos agregados y estado de `npm audit`. |
| `src/test/dillingher.test.ts` | Suite automatizada de sincronización, BPM, cortes exactos, paletas, SRT/VTT, FFmpeg y `trimStartMs`. |

---

## 2. Problemas encontrados

### Corregidos en `d096723` (auditoría previa del PR #2)
1. **CRÍTICO — FFmpeg ignoraba `trimStartMs` y duración:** `buildFfmpegMp4Command` no incluía `-ss HH:MM:SS.mmm`, `-t <duración>` ni el sufijo real del `.webm` descargado (`-1080p-subtitulado.webm` / `-1080p-limpio.webm`).
2. **CRÍTICO — Preview en `audioEngine.ts` reiniciaba el loop en `0:00` y no fijaba `preservesPitch`:** `audio.loop = true` volvía al inicio del archivo y `audio.play()` corría antes de `loadedmetadata`.
3. **CRÍTICO — Exportación en `videoExporter.ts` sin `audioCtx.resume()`, sin duración exacta en `source.start(...)`, errores silenciados y falta de fallback de `MediaRecorder` para Safari.**
4. **MEDIO — Recorte vertical centraba en `0.5` (riesgo de cortar cabezas) y subtítulos `classic` sin `strokeText` oscuro en `captionLines`.**
5. **MEDIO — Detección de golpes insuficiente en mezclas rock muy comprimidas.**
6. **MEDIO — Falta de visibilidad de `trimStartMs` en `ExportModal` y `LeftPanel`, falta de aviso cuando la canción dura menos que el reel y `accept` sin extensiones explícitas para Safari.**
7. **BAJO — `renderCoverPngBlob` fijado en `450ms` en lugar de `min(900, firstSceneDur * 0.6)`.**

### Corregidos en esta etapa de auditoría
8. **MEDIO — Subtítulos de apertura/cierre demasiado centrados (`verticalPosition: 0.54`) en `src/constants/dillingher.ts`:** en fotos verticales de integrantes (`9:16`), los rostros suelen ubicarse entre `0.22` y `0.52`. Se ajustó a `0.68` para apertura/cierre (y `0.72` para escenas con letra), manteniéndolos debajo de los rostros y por encima de la zona insegura inferior de Reels/TikTok (`0.82`).
9. **BAJO — Numeración `.VTT` inconsistente en `src/lib/subtitles.ts`:** `exportToVtt` usaba `idx + 1` en vez de `blocks.length`, pudiendo saltar números si una escena no tenía texto.

### Observaciones conocidas (sin modificar para no introducir riesgo sin navegador real)
10. **Arranque en frío de la preview en `src/components/EditorStudio.tsx`:** el `requestAnimationFrame` visual inicia inmediatamente mientras `audioPlayerRef.current.start(...)` espera `loadedmetadata` en el primer play; esto puede generar un leve desfase solo en la preview interactiva. **No afecta la exportación**, porque `videoExporter.ts` decodifica todo el audio *antes* de iniciar `recorder.start(150)` y `performance.now()`.
11. **Cambio de duración en `DillingherStudio.tsx`:** al cambiar entre `12/15/30/60s` se recalcula el mejor tramo automáticamente (`findBestSegment`), sobrescribiendo un ajuste manual previo del slider si se cambia la duración después.

---

## 3. Correcciones realizadas en esta etapa

- `src/constants/dillingher.ts`: cambio de `verticalPosition` en escenas de apertura/cierre de `0.54` a `0.68` (protege rostros y respeta zona segura `<= 0.82`).
- `src/lib/subtitles.ts`: numeración secuencial en `exportToVtt` (`blocks.length`) coincidiendo con `exportToSrt`.
- `src/test/dillingher.test.ts`: pruebas parametrizadas para **6 puntos de inicio distintos** (`0ms`, `15000ms`, `45000ms`, `72500ms`, `90000ms`, `170000ms`) sobre la pista de referencia de `218s` (`3:38`), verificando `trimStartMs`, `computeAudioTrimBounds`, `FFmpeg -ss`, `SRT/VTT` secuenciales, `Ken Burns` (`fit: 'cover'`), duración exacta de `30000ms` y posición de subtítulos libre de rostros (`0.66–0.76`).

---

## 4. Pruebas automatizadas ejecutadas

| Verificación | Resultado | Evidencia |
| --- | --- | --- |
| `npm run typecheck` (`tsc -b --noEmit`) | **PASS** | 0 errores |
| `npm run lint` (`eslint .`) | **PASS** | 0 errores / 0 warnings |
| `npm test` (`vitest run`) | **PASS** | **11/11 archivos, 55/55 tests** (`dillingher.test.ts`: 17/17) |
| `npm run build` (`tsc -b && vite build`) | **PASS** | `dist/assets/index-DBA8UPVh.js` 462.27 kB (3.63s) |
| Verificación de `console.*` en `src/` | **PASS** | Solo 1 `console.error` intencional en `ErrorBoundary.tsx` |
| Verificación `trimStartMs` multi-punto | **PASS** | `0s`, `15s`, `45s`, `72.5s`, `90s`, `170s`, `200s` (loop), `250s` (clamp `217.9s`) |
| Verificación de cortes `12 / 15 / 30 / 60 s` | **PASS** | Suma exacta en ms en todos los casos |
| Verificación FFmpeg | **PASS** | `-ss HH:MM:SS.mmm` antes de `-i`, `-t`, `libx264`, `yuv420p`, `aac 256k`, `+faststart`, sin `-af`, nombres saneados |
| Verificación `detectExtensionFromMime` | **PASS** | Nunca etiqueta WebM como MP4 |

---

## 5. Resultados por navegador

> **Declaración honesta:** este sandbox **no tiene instalados** binarios de `chromium`, `google-chrome`, `firefox`, `playwright` ni `ffmpeg` (verificado con `which` y `node_modules/.bin/`). Por lo tanto, **NO se declara probado en navegador real** ningún flujo de grabación/descarga hasta ejecutar la validación manual.

| Navegador | Estado de prueba real | Revisión estática de compatibilidad |
| --- | --- | --- |
| **Chrome** | **NO PROBADO EN ESTE SANDBOX** | Compatible por diseño con `captureStream`, `MediaRecorder` (WebM VP9/VP8 o MP4 H.264 según versión) y Web Audio API. Pendiente validar grabación y reproducción real en Preview. |
| **Safari** (macOS / iOS) | **NO PROBADO EN ESTE SANDBOX** | Se añadieron `webkitAudioContext`, `webkitPreservesPitch`, espera a `loadedmetadata` antes de seek/play, extensiones explícitas en `<input accept>`, y fallback `new MediaRecorder(combinedStream)`. Pendiente validar en dispositivo real. |
| **Firefox** | **NO PROBADO EN ESTE SANDBOX** | Compatible por diseño con `captureStream`, WebM VP9/VP8, `mozPreservesPitch` y Web Audio API. Pendiente validar grabación y sincronización real. |

---

## 6. Validación WebM

- **Estado en código / tests:** **VERIFICADA lógica de selección y empaquetado.** `pickSupportedVideoFormat` prioriza `vp9,opus` → `vp8,opus` → `vp9` → `vp8` → `video/webm`. `detectExtensionFromMime` lee el `recorder.mimeType` real para evitar renombrar archivos erróneamente.
- **Estado de archivo `.webm` real grabado:** **PENDIENTE** (requiere Chrome/Firefox real con audio y fotos).

---

## 7. Validación MP4 H.264 y FFmpeg

- **Nativo en navegador:** detecta `video/mp4;codecs=avc1.42E01E,mp4a.40.2`, `avc1.4D401F,mp4a.40.2`, `avc1` y `video/mp4`. Solo usa `.mp4` si `MediaRecorder` realmente lo soporta y devuelve `mp4` en `recorder.mimeType`.
- **Conversión local gratuita con FFmpeg:** comando exacto generado para cualquier punto de inicio (`-ss`), duración (`-t`), `libx264`, `yuv420p`, `aac 256k`, `+faststart`, `-shortest` y sin filtros `-af`.
  - Ejemplo para *Cada vez que te veo* (`00:45`, `30s`, `1080×1920` subtitulado):
    ```bash
    ffmpeg -i "dillingher-cada-vez-que-te-veo-30s-1080p-subtitulado.webm" -ss 00:00:45.000 -i "Cada vez que te veo.mp3" -map 0:v:0 -map 1:a:0 -c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p -r 30 -c:a aac -b:a 256k -t 30.000 -shortest -movflags +faststart "dillingher-cada-vez-que-te-veo-30s-1080p-subtitulado.mp4"
    ```
- **Ejecución real de `ffmpeg` en este sandbox:** **NO EJECUTADA** (`ffmpeg` no instalado en el entorno).

---

## 8. Resultado audiovisual real — `Cada vez que te veo` (DILLINGHER)

- **Estado:** **PENDIENTE (NO APROBADA NI SIMULADA).**
- **Motivo:** los archivos reales **`Cada vez que te veo.mp3`** y las **fotografías originales de DILLINGHER** no están presentes en el repositorio ni en el entorno local del sandbox (verificado con `find`: 0 archivos de audio/imagen en el workspace).
- **Qué SÍ se ejecutó:** simulación automatizada con señal sintética de `218s` (`3:38`, dinámica y comprimida) verificando detección de BPM/golpes, mejor tramo (`78–118s`), `trimStartMs` (`0:00`, `0:15`, `0:45`, `1:12.5`, `1:30`, `2:50`, `3:20`, `4:10` clampeado), cortes exactos `12/30/60s`, roles de integrantes, subtítulos secuenciales y comando FFmpeg.
- **Cómo completar esta etapa:** abrir la URL Preview del PR #2 (`https://video-reel-maker-git-arena-615e7-b03962-sebastisnzoths-projects.vercel.app`) en Chrome/Safari con el `.mp3` y fotos reales, exportar `00:45` (`30s`, `1080×1920`, subtítulos activados) y completar la lista de comprobación de reproducción móvil y encuadre.

---

## 9. Dependencias y seguridad

- Sin nuevas dependencias agregadas en esta fase ni upgrades mayores.
- Dependencias de producción (`package.json`): `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `@neondatabase/serverless`, `dotenv`, `lucide-react`, `react`, `react-dom`, `zod`.
- **`npm audit --omit=dev`:** 1 alerta alta preexistente en `zod < 4.6.6` (`GHSA-mrhx-c7xc-m3w5`). Se mantiene `zod@^3.24.4` según la regla de no realizar upgrades mayores en esta fase; se recomienda planificar migración a Zod v4 en un PR independiente.
- Saneamiento de nombres en el comando FFmpeg contra caracteres especiales de shell (`"`, `` ` ``, `$`, `\r`, `\n`).
- Sin secretos modificados ni cambios en Vercel.

---

## 10. Confirmación de coste cero (USD 0)

- El análisis de audio, forma de onda, detección de golpes, edición de escenas, Ken Burns, subtítulos `.SRT/.VTT`, portada PNG `1080×1920` y renderizado de video operan **100% localmente en el navegador**.
- La conversión opcional a MP4 H.264 usa **FFmpeg local (software libre y gratuito)**.
- No se contrató ningún servicio pago, no se activaron suscripciones y no se agregó ninguna API externa ni infraestructura nueva. *(El módulo opcional Agnes AI solo corre si el usuario ingresa su propia API key; no es necesario para DILLINGHER Video Reel Maker.)*

---

## 11. Riesgos pendientes y criterio de aprobación

| Criterio (Etapa 6) | Estado |
| --- | --- |
| Todas las pruebas automatizadas pasan | **CUMPLIDO** (55/55) |
| Sincronización de audio (`trimStartMs`) comprobada en código/tests | **CUMPLIDO** |
| Exportación WebM implementada y verificada por lógica | **CUMPLIDO** (pendiente prueba en navegador real) |
| Exportación MP4 validada o limitaciones documentadas | **CUMPLIDO** (detección nativa + fallback FFmpeg documentado) |
| Sin regresiones / informe completo | **CUMPLIDO** |
| **Prueba audiovisual real DILLINGHER (`Cada vez que te veo.mp3` + fotos + Chrome/Safari/móvil)** | **PENDIENTE** |

### Riesgos pendientes
1. Falta validar con el archivo real `Cada vez que te veo.mp3` y las fotos originales de DILLINGHER en Chrome, Safari y móvil (encuadre real de rostros, escucha del corte exacto en `00:45`, reproducción móvil).
2. En modo invitado (sin S3 configurado), los archivos `blob:` locales no persisten tras recargar la página.
3. Vulnerabilidad alta preexistente en `zod < 4.6.6` (`GHSA-mrhx-c7xc-m3w5`), pendiente de PR separado.
4. Posible micro-desfase solo en el primer Play de la *preview* en frío (`EditorStudio.tsx` no espera `loadedmetadata` antes de iniciar `requestAnimationFrame`); la exportación sí espera la decodificación completa.

### Recomendación de integración
**Mantener el PR #2 ABIERTO y SIN MERGE** hasta completar la prueba audiovisual real con `Cada vez que te veo.mp3`, las fotos originales de DILLINGHER y verificación en Chrome/Safari móvil sobre la URL Preview del PR #2. A nivel de código, tests automatizados, CI y coste cero, el PR está listo para esa última validación humana.
