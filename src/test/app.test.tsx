import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';

describe('ReelForge Studio App integration', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders dashboard with templates, starter reels and Agnes API input', async () => {
    render(<App />);
    expect(await screen.findByText(/Crea reels verticales listos para publicar/i)).toBeInTheDocument();
    expect(screen.getByText('Lanzamiento de Producto')).toBeInTheDocument();
    expect(screen.getByText('Lanzamiento · ReelForge 2.0')).toBeInTheDocument();
    expect(screen.getByLabelText(/API Key de Agnes AI/i)).toBeInTheDocument();
  });

  it('saves, toggles visibility and removes Agnes API key from Home', async () => {
    const user = userEvent.setup();
    render(<App />);

    const input = await screen.findByLabelText(/API Key de Agnes AI/i);
    expect(input).toHaveAttribute('type', 'password');

    await user.type(input, 'agnes_demo_key_9876');
    await user.click(screen.getByRole('button', { name: /Mostrar API key de Agnes/i }));
    expect(input).toHaveAttribute('type', 'text');

    await user.click(screen.getByRole('button', { name: /^Guardar$/i }));
    expect(await screen.findByText(/Configurada \(agne••••9876\)/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Agnes OK/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Eliminar API key de Agnes/i }));
    expect(await screen.findByText(/Sin configurar/i)).toBeInTheDocument();
    expect(input).toHaveValue('');
  });

  it('generates video from photo URL on Home and opens it as a Reel in Editor', async () => {
    let agnesPollCount = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/auth')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ configured: false, host: null, user: null }),
        };
      }
      if (url === '/api/agnes/videos') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            video_id: 'video_home_1',
            model: 'agnes-video-2.5',
            status: 'queued',
            progress: 0,
          }),
        };
      }
      agnesPollCount += 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'completed',
          progress: 100,
          seconds: '5',
          size: '720P',
          url: 'https://cdn.example.com/generated-reel.mp4',
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    render(<App />);

    // Save Agnes API key first
    const keyInput = await screen.findByLabelText(/API Key de Agnes AI/i);
    await user.type(keyInput, 'agnes_live_test_1234');
    await user.click(screen.getByRole('button', { name: /^Guardar$/i }));
    expect(await screen.findByText(/Configurada/i)).toBeInTheDocument();

    // Paste public photo URL and click generate
    const photoUrlInput = screen.getByLabelText(/Foto inicial \(primer fotograma\)/i);
    await user.type(photoUrlInput, 'https://example.com/portrait.jpg');
    await user.click(screen.getByRole('button', { name: /Generar video desde foto/i }));

    expect(
      await screen.findByRole('button', { name: /Abrir como Reel/i }, { timeout: 6000 }),
    ).toBeInTheDocument();
    expect(agnesPollCount).toBe(1);

    await user.click(screen.getByRole('button', { name: /Abrir como Reel/i }));
    expect(await screen.findByLabelText(/Título del reel/i)).toHaveValue(
      'Reel desde Foto (Agnes AI)',
    );
    vi.unstubAllGlobals();
  });

  it('uploads a local photo, sends it directly, and offers 1-click Agnes Image rehost retry on URL rejection', async () => {
    const agnesCalls: Array<{ url: string; body?: unknown }> = [];
    let videoAttempts = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('/api/auth')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ configured: false, host: null, user: null }),
        };
      }
      agnesCalls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });

      if (url === '/api/agnes/videos?action=host-image') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: [{ url: 'https://storage.googleapis.com/agnes-aigc/rehosted.png' }],
          }),
        };
      }
      if (url === '/api/agnes/videos') {
        videoAttempts += 1;
        if (videoAttempts === 1) {
          return {
            ok: false,
            status: 400,
            json: async () => ({
              error: { message: 'first_frame must be a valid HTTP URL' },
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            video_id: 'video_retry_1',
            model: 'agnes-video-2.5',
            status: 'queued',
            progress: 0,
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'completed',
          progress: 100,
          seconds: '5',
          size: '720P',
          url: 'https://cdn.example.com/retried-reel.mp4',
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    render(<App />);

    // Save Agnes API key
    const keyInput = await screen.findByLabelText(/API Key de Agnes AI/i);
    await user.type(keyInput, 'agnes_local_test_5678');
    await user.click(screen.getByRole('button', { name: /^Guardar$/i }));
    expect(await screen.findByText(/Configurada/i)).toBeInTheDocument();

    // Empty submit highlights dropzone with helpful guidance
    await user.click(screen.getByRole('button', { name: /Generar video desde foto/i }));
    expect(
      await screen.findByText(/Elige o arrastra una foto arriba, pégala con Ctrl\+V/i),
    ).toBeInTheDocument();

    // Clicking the dropzone button triggers the file input without recursion
    const fileInput = screen.getByLabelText(/Subir archivo de foto inicial/i) as HTMLInputElement;
    const clickSpy = vi.spyOn(fileInput, 'click');
    await user.click(screen.getByRole('button', { name: /Seleccionar o arrastrar foto inicial/i }));
    expect(clickSpy).toHaveBeenCalledTimes(1);

    // Upload a local image file
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'selfie.jpg', {
      type: 'image/jpeg',
    });
    await user.upload(fileInput, file);
    expect(
      await screen.findByText(/Optimizada y lista para enviar directo a Agnes AI/i, undefined, {
        timeout: 4500,
      }),
    ).toBeInTheDocument();

    // Generate sends the Data URI directly; Agnes responds 400 demanding HTTP URL
    await user.click(screen.getByRole('button', { name: /Generar video desde foto/i }));
    const rehostBtn = await screen.findByRole('button', {
      name: /Publicar enlace HTTPS vía Agnes Image y reintentar/i,
    });
    expect(agnesCalls[0]?.url).toBe('/api/agnes/videos');

    // Click 1-click rehost & retry -> calls host-image, then retries POST /v1/videos and polls
    await user.click(rehostBtn);
    expect(
      await screen.findByRole('button', { name: /Abrir como Reel/i }, { timeout: 6000 }),
    ).toBeInTheDocument();
    expect(agnesCalls[1]?.url).toBe('/api/agnes/videos?action=host-image');
    expect((agnesCalls[2]?.body as { first_frame?: string })?.first_frame).toBe(
      'https://storage.googleapis.com/agnes-aigc/rehosted.png',
    );

    vi.unstubAllGlobals();
  }, 15000);

  it('creates a new reel, edits scene headline, adds scene, undoes and opens export modal', async () => {
    const user = userEvent.setup();
    render(<App />);

    const newBtn = await screen.findByRole('button', { name: /Nuevo reel/i });
    await user.click(newBtn);

    expect(await screen.findByLabelText(/Título del reel/i)).toHaveValue('Nuevo Reel');

    const titleInput = screen.getByLabelText(/Título del reel/i);
    await user.clear(titleInput);
    await user.type(titleInput, 'Mi Campaña Vertical');
    expect(titleInput).toHaveValue('Mi Campaña Vertical');

    await user.click(screen.getByRole('button', { name: /Añadir escena/i }));
    await waitFor(() => {
      expect(screen.getByText(/2 escenas/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /^Deshacer$/i }));
    await waitFor(() => {
      expect(screen.getByText(/1 escena/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Exportar/i }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/WebM HD 1080p/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /\.SRT/i })).toBeInTheDocument();
  });

  it('generates multi-scene reel from script tab', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: /Nuevo reel/i }));
    await user.click(screen.getByRole('button', { name: /^Guion$/i }));

    await user.type(screen.getByPlaceholderText(/productividad con IA/i), 'diseño UX');
    await user.click(screen.getByRole('button', { name: /Generar escenas/i }));

    await waitFor(() => {
      expect(screen.getByText(/4 escenas ·/i)).toBeInTheDocument();
      expect(screen.getByText(/Se generaron 4 escenas listas para editar/i)).toBeInTheDocument();
    });
  });
});
