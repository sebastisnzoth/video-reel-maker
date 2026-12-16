import crypto from 'node:crypto';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const DEFAULT_BUCKET = 'assets';
const DEFAULT_REGION = 'us-east-1';

export interface S3EnvConfig {
  endpoint?: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicBaseUrl?: string;
}

export function getS3EnvConfig(): S3EnvConfig | null {
  const accessKeyId =
    process.env.AWS_ACCESS_KEY_ID?.trim() || process.env.S3_ACCESS_KEY_ID?.trim() || '';
  const secretAccessKey =
    process.env.AWS_SECRET_ACCESS_KEY?.trim() || process.env.S3_SECRET_ACCESS_KEY?.trim() || '';

  if (!accessKeyId || !secretAccessKey) {
    return null;
  }

  const endpoint =
    process.env.AWS_ENDPOINT_URL_S3?.trim() ||
    process.env.AWS_ENDPOINT_URL?.trim() ||
    process.env.S3_ENDPOINT?.trim() ||
    undefined;

  const region =
    process.env.AWS_REGION?.trim() ||
    process.env.AWS_DEFAULT_REGION?.trim() ||
    process.env.S3_REGION?.trim() ||
    DEFAULT_REGION;

  const bucket =
    process.env.S3_BUCKET?.trim() || process.env.AWS_S3_BUCKET?.trim() || DEFAULT_BUCKET;

  const publicBaseUrl = process.env.S3_PUBLIC_BASE_URL?.trim().replace(/\/+$/, '') || undefined;

  return {
    endpoint,
    region,
    accessKeyId,
    secretAccessKey,
    bucket,
    publicBaseUrl,
  };
}

export function isS3Configured(): boolean {
  return getS3EnvConfig() !== null;
}

export function getS3Bucket(): string {
  return getS3EnvConfig()?.bucket ?? DEFAULT_BUCKET;
}

export function getS3ConfigSummary(): { configured: boolean; bucket: string | null; host: string | null } {
  const cfg = getS3EnvConfig();
  if (!cfg) return { configured: false, bucket: null, host: null };
  let host: string | null = null;
  if (cfg.endpoint) {
    try {
      host = new URL(cfg.endpoint).host;
    } catch {
      host = null;
    }
  } else {
    host = `s3.${cfg.region}.amazonaws.com`;
  }
  return { configured: true, bucket: cfg.bucket, host };
}

let cachedClient: S3Client | null = null;
let cachedSignature = '';

export function getS3Client(): { client: S3Client; config: S3EnvConfig } {
  const config = getS3EnvConfig();
  if (!config) {
    throw new Error(
      'Almacenamiento S3 no configurado. Define AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY y AWS_ENDPOINT_URL_S3 (o AWS_REGION).',
    );
  }
  const sig = `${config.endpoint ?? ''}|${config.region}|${config.accessKeyId}|${config.bucket}`;
  if (!cachedClient || cachedSignature !== sig) {
    cachedClient = new S3Client({
      forcePathStyle: true,
      region: config.region,
      ...(config.endpoint ? { endpoint: config.endpoint } : {}),
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
    cachedSignature = sig;
  }
  return { client: cachedClient, config };
}

export function sanitizeObjectFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? 'asset';
  return base.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^\.+/, '').slice(0, 96) || 'asset';
}

export function buildObjectKey(userId: string, name: string): string {
  const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, '') || 'user';
  const safeFile = sanitizeObjectFileName(name);
  return `uploads/${safeUser}/${crypto.randomUUID()}-${safeFile}`;
}

export async function putObjectToS3(
  key: string,
  body: Buffer,
  contentType: string,
): Promise<{ bucket: string; key: string }> {
  const { client, config } = getS3Client();
  await client.send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
  );
  return { bucket: config.bucket, key };
}

export async function createPresignedPutUrl(
  key: string,
  contentType: string,
  expiresIn = 300,
): Promise<string> {
  const { client, config } = getS3Client();
  return getSignedUrl(
    client,
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      ContentType: contentType,
    }),
    { expiresIn },
  );
}

export async function createPresignedGetUrl(
  key: string,
  expiresIn = 3600,
): Promise<string> {
  const { client, config } = getS3Client();
  if (config.publicBaseUrl) {
    return `${config.publicBaseUrl}/${key.replace(/^\/+/, '')}`;
  }
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: config.bucket,
      Key: key,
    }),
    { expiresIn },
  );
}
