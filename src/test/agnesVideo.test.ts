import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AGNES_BASE_URL, type AgnesConfig } from '../lib/agnesConfig';
import {
  buildAgnesVideoPayload,
  generateVideoFromPhoto,
  getAgnesPollUrl,
  hostPhotoViaAgnesImage,
  isAllowlistedAgnesUrl,
  isDataImageUrl,
  isUrlRequiredRejection,
} from '../lib/agnesVideo';

const mockConfig: AgnesConfig = {
  apiKey: 'agnes_test_key_9999',
  baseUrl: DEFAULT_AGNES_BASE_URL,
  videoModel: 'agnes-video-2.5',
  updatedAt: '2026-12-16T00:00:00.000Z',
};

describe('agnesVideo (Image-to-Video)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('builds valid keyframe payload with first and optional last frame', () => {
    const payload = buildAgnesVideoPayload({
      model: 'agnes-video-2.5',
      mode: 'keyframe',
      prompt: 'Slow cinematic zoom',
      firstFrameUrl: 'https://example.com/start.jpg',
      lastFrameUrl: 'https://example.com/end.jpg',
      seconds: 6,
      size: '1080P',
      aspectRatio: '9:16',
    });

    expect(payload).toEqual({
      model: 'agnes-video-2.5',
      mode: 'keyframe',
      prompt: 'Slow cinematic zoom',
      seconds: '6',
      size: '1080P',
      n: 1,
      first_frame: 'https://example.com/start.jpg',
      last_frame: 'https://example.com/end.jpg',
    });
    expect(payload).not.toHaveProperty('aspect_ratio');
    expect(payload).not.toHaveProperty('images');
  });

  it('builds reference payload, adds <Picture 1> and forces 720P for flash model', () => {
    const payload = buildAgnesVideoPayload({
      model: 'agnes-video-2.5-flash',
      mode: 'reference',
      prompt: 'Camera orbits the product smoothly',
      firstFrameUrl: 'https://example.com/product.png',
      seconds: 25,
      size: '2K',
      aspectRatio: '1:1',
    });

    expect(payload.size).toBe('720P');
    expect(payload.seconds).toBe('12');
    expect(payload.aspect_ratio).toBe('1:1');
    expect(payload.images).toEqual(['https://example.com/product.png']);
    expect(payload).not.toHaveProperty('first_frame');
    expect(String(payload.prompt)).toContain('<Picture 1>');
  });

  it('validates missing frame/prompt and computes origin poll URL correctly', () => {
    expect(() =>
      buildAgnesVideoPayload({
        model: 'agnes-video-2.5',
        mode: 'keyframe',
        prompt: 'Move camera',
        firstFrameUrl: '',
        seconds: 5,
        size: '720P',
        aspectRatio: '9:16',
      }),
    ).toThrow();

    expect(getAgnesPollUrl(DEFAULT_AGNES_BASE_URL, 'video_abc', 'agnes-video-2.5')).toBe(
      'https://apihub.agnes-ai.com/agnesapi?video_id=video_abc&model_name=agnes-video-2.5',
    );
    expect(isAllowlistedAgnesUrl(DEFAULT_AGNES_BASE_URL)).toBe(true);
    expect(isAllowlistedAgnesUrl('https://evil.example.com/v1')).toBe(false);
  });

  it('runs full async create + poll flow until completed via proxy', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: 'task_1',
          task_id: 'task_1',
          video_id: 'video_123',
          model: 'agnes-video-2.5',
          status: 'queued',
          progress: 0,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: 'task_1',
          status: 'in_progress',
          progress: 55,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: 'task_1',
          status: 'completed',
          progress: 100,
          seconds: '5',
          size: '720P',
          url: 'https://cdn.example.com/out.mp4',
        }),
      });

    const statuses: number[] = [];
    const result = await generateVideoFromPhoto(
      mockConfig,
      {
        model: 'agnes-video-2.5',
        mode: 'keyframe',
        prompt: 'Subtle motion',
        firstFrameUrl: 'https://example.com/photo.jpg',
        seconds: 5,
        size: '720P',
        aspectRatio: '9:16',
      },
      {
        pollIntervalMs: 1,
        onStatus: (s) => statuses.push(s.progress),
      },
    );

    expect(result.videoUrl).toBe('https://cdn.example.com/out.mp4');
    expect(result.videoId).toBe('video_123');
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/agnes/videos',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/agnes/videos?video_id=video_123&model_name=agnes-video-2.5',
      expect.objectContaining({ method: 'GET' }),
    );
    expect(statuses.at(-1)).toBe(100);
  });

  it('throws clear error when Agnes task fails', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          video_id: 'video_fail',
          model: 'agnes-video-2.5',
          status: 'queued',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          status: 'failed',
          error: { message: 'Invalid reference media' },
        }),
      });

    await expect(
      generateVideoFromPhoto(
        mockConfig,
        {
          model: 'agnes-video-2.5',
          mode: 'keyframe',
          prompt: 'Zoom in',
          firstFrameUrl: 'https://example.com/bad.jpg',
          seconds: 5,
          size: '720P',
          aspectRatio: '9:16',
        },
        { pollIntervalMs: 1 },
      ),
    ).rejects.toThrow('Invalid reference media');
  });

  it('detects data URIs, URL-only rejections and hosts image via Agnes Image proxy', async () => {
    expect(isDataImageUrl('data:image/jpeg;base64,/9j/4AAQ')).toBe(true);
    expect(isDataImageUrl('https://example.com/a.jpg')).toBe(false);
    expect(isUrlRequiredRejection('first_frame must be a valid HTTP URL')).toBe(true);
    expect(isUrlRequiredRejection('Insufficient balance')).toBe(false);

    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        data: [{ url: 'https://storage.googleapis.com/agnes-aigc/hosted.png' }],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const hosted = await hostPhotoViaAgnesImage(mockConfig, 'data:image/jpeg;base64,/9j/4AAQ');
    expect(hosted).toBe('https://storage.googleapis.com/agnes-aigc/hosted.png');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/agnes/videos?action=host-image',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'x-agnes-api-key': mockConfig.apiKey }),
      }),
    );
  });
});
