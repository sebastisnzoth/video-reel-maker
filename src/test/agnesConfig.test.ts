import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AGNES_CONFIG_STORAGE_KEY,
  DEFAULT_AGNES_BASE_URL,
  DEFAULT_AGNES_VIDEO_MODEL,
  clearAgnesConfig,
  loadAgnesConfig,
  maskApiKey,
  normalizeBaseUrl,
  saveAgnesConfig,
  testAgnesConnection,
} from '../lib/agnesConfig';

describe('agnesConfig', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('saves, loads, normalizes URL and clears Agnes API config', () => {
    expect(loadAgnesConfig()).toBeNull();

    const saved = saveAgnesConfig({
      apiKey: '  agnes_test_secret_12345  ',
      baseUrl: 'https://apihub.agnes-ai.com/v1///',
      videoModel: '',
    });

    expect(saved.apiKey).toBe('agnes_test_secret_12345');
    expect(saved.baseUrl).toBe(DEFAULT_AGNES_BASE_URL);
    expect(saved.videoModel).toBe(DEFAULT_AGNES_VIDEO_MODEL);
    expect(localStorage.getItem(AGNES_CONFIG_STORAGE_KEY)).toBeTruthy();

    expect(loadAgnesConfig()?.apiKey).toBe('agnes_test_secret_12345');

    clearAgnesConfig();
    expect(loadAgnesConfig()).toBeNull();
  });

  it('rejects empty key or non-http URLs', () => {
    expect(() => saveAgnesConfig({ apiKey: '   ' })).toThrow();
    expect(() =>
      saveAgnesConfig({ apiKey: 'key_123456', baseUrl: 'javascript:alert(1)' }),
    ).toThrow();
    expect(normalizeBaseUrl('https://example.com/v1/')).toBe('https://example.com/v1');
  });

  it('masks API keys safely', () => {
    expect(maskApiKey('short')).toBe('••••••••');
    expect(maskApiKey('agnes_1234567890abcd')).toBe('agne••••abcd');
  });

  it('tests connection honestly across ok, 401 and network/CORS errors', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    fetchMock.mockResolvedValueOnce({ ok: true, status: 200 });
    const okRes = await testAgnesConnection({
      apiKey: 'agnes_valid_key',
      baseUrl: DEFAULT_AGNES_BASE_URL,
    });
    expect(okRes.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/agnes/videos?action=models',
      expect.objectContaining({
        headers: { 'x-agnes-api-key': 'agnes_valid_key' },
      }),
    );

    fetchMock.mockResolvedValueOnce({ ok: false, status: 401 });
    const authRes = await testAgnesConnection({
      apiKey: 'agnes_bad_key',
      baseUrl: DEFAULT_AGNES_BASE_URL,
    });
    expect(authRes.ok).toBe(false);
    expect(authRes.message).toContain('401');

    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const corsRes = await testAgnesConnection({
      apiKey: 'agnes_key',
      baseUrl: DEFAULT_AGNES_BASE_URL,
    });
    expect(corsRes.ok).toBe(false);
    expect(corsRes.message.toLowerCase()).toContain('cors');
  });
});
