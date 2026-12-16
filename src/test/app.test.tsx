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
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          video_id: 'video_home_1',
          model: 'agnes-video-2.5',
          status: 'queued',
          progress: 0,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          status: 'completed',
          progress: 100,
          seconds: '5',
          size: '720P',
          url: 'https://cdn.example.com/generated-reel.mp4',
        }),
      });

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

    await user.click(screen.getByRole('button', { name: /Abrir como Reel/i }));
    expect(await screen.findByLabelText(/Título del reel/i)).toHaveValue(
      'Reel desde Foto (Agnes AI)',
    );
    vi.unstubAllGlobals();
  });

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
