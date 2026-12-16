import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildObjectKey,
  createPresignedGetUrl,
  createPresignedPutUrl,
  getS3Bucket,
  getS3ConfigSummary,
  isS3Configured,
  sanitizeObjectFileName,
} from '../../api/_lib/s3';

describe('S3 object storage helpers (presigned URLs & path-style)', () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.AWS_ACCESS_KEY_ID;
    delete process.env.AWS_SECRET_ACCESS_KEY;
    delete process.env.AWS_ENDPOINT_URL_S3;
    delete process.env.AWS_REGION;
    delete process.env.S3_BUCKET;
    delete process.env.S3_PUBLIC_BASE_URL;
  });

  afterEach(() => {
    process.env = { ...savedEnv };
  });

  it('reports unconfigured when credentials are missing and defaults bucket to assets', () => {
    expect(isS3Configured()).toBe(false);
    expect(getS3Bucket()).toBe('assets');
    expect(getS3ConfigSummary()).toEqual({ configured: false, bucket: null, host: null });
  });

  it('sanitizes filenames and prevents path traversal in object keys', () => {
    expect(sanitizeObjectFileName('../../Mi Foto (Final)!.PNG')).toBe('mi-foto-final-.png');
    const key = buildObjectKey('user-123', '../secret/avatar.jpg');
    expect(key).toMatch(/^uploads\/user-123\/[0-9a-f-]{36}-avatar\.jpg$/);
    expect(key).not.toContain('..');
  });

  it('generates path-style presigned PUT and GET URLs without leaking secrets', async () => {
    process.env.AWS_ACCESS_KEY_ID = 'test_access_key';
    process.env.AWS_SECRET_ACCESS_KEY = 'test_secret_key';
    process.env.AWS_REGION = 'us-east-1';
    process.env.AWS_ENDPOINT_URL_S3 = 'https://storage.example.com';

    expect(isS3Configured()).toBe(true);
    const summary = getS3ConfigSummary();
    expect(summary).toEqual({
      configured: true,
      bucket: 'assets',
      host: 'storage.example.com',
    });
    expect(JSON.stringify(summary)).not.toContain('test_secret_key');

    const putUrl = await createPresignedPutUrl('uploads/u1/test.png', 'image/png', 300);
    expect(putUrl).toContain('https://storage.example.com/assets/uploads/u1/test.png');
    expect(putUrl).toContain('X-Amz-Signature=');
    expect(putUrl).toContain('X-Amz-Expires=300');

    const getUrl = await createPresignedGetUrl('uploads/u1/test.png', 3600);
    expect(getUrl).toContain('https://storage.example.com/assets/uploads/u1/test.png');
    expect(getUrl).toContain('X-Amz-Signature=');
    expect(getUrl).toContain('X-Amz-Expires=3600');
  });
});
