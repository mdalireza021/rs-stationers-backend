import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../config/configuration.js';
import { redactCredentials } from '../../common/utils/redact.util.js';

const MASK = '***';

/** Shapes of secrets, whatever their value. */
const PATTERNS: readonly [RegExp, string][] = [
  [/(authorization:?\s*)(bearer|token|basic)\s+[^\s,;"']+/gi, `$1$2 ${MASK}`],
  [/\bbearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, `Bearer ${MASK}`],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}/g, MASK],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}/g, MASK],
  [/\bnapi_[A-Za-z0-9]{20,}/g, MASK],
  // Presigned URLs: the signature and credential are in the query string.
  [/(X-Amz-(?:Signature|Credential|Security-Token)=)[^&\s"']+/gi, `$1${MASK}`],
  [/(Signature=)[A-Fa-f0-9]{16,}/g, `$1${MASK}`],
  [
    /(password|passwd|pwd|secret|token|api[_-]?key)(["']?\s*[:=]\s*["']?)[^\s"'&,;]{3,}/gi,
    `$1$2${MASK}`,
  ],
  // Vercel deploy hook URLs carry their secret in the path.
  [
    /(api\.vercel\.com\/v1\/integrations\/deploy\/)[A-Za-z0-9_/-]+/g,
    `$1${MASK}`,
  ],
  // Cloudflare R2 / S3 hosts are fine to show, but not signed query strings.
  [/(https?:\/\/[^\s?"']+)\?[^\s"']*X-Amz-[^\s"']*/gi, `$1?${MASK}`],
];

const CONFIGURED_SECRET_KEYS = [
  'neon.apiKey',
  'github.token',
  'storage.secretAccessKey',
  'storage.accessKeyId',
  'workerSecret',
  'vercel.apiToken',
  'vercel.deployHookUrl',
] as const;

/**
 * Removes secrets from text before it is stored, logged or returned: the
 * configured values themselves, and anything shaped like a connection string,
 * token or presigned URL. Applied to every error this module keeps.
 */
@Injectable()
export class SecretRedactor {
  private readonly secrets: string[];

  constructor(config: ConfigService<AppConfig, true>) {
    const system = config.get('system', { infer: true });
    this.secrets = secretsOf(system as unknown as Record<string, unknown>);
    const dbUrl = config.get('database.url', { infer: true });
    if (dbUrl) this.secrets.push(dbUrl);
  }

  redact(text: string, maxLength = 2000): string {
    let out = text;
    for (const secret of this.secrets) out = out.split(secret).join(MASK);
    out = redactCredentials(out);
    for (const [pattern, replacement] of PATTERNS) {
      out = out.replace(pattern, replacement);
    }
    return out.length > maxLength ? `${out.slice(0, maxLength)}…` : out;
  }

  /** A safe message for any thrown value. */
  describe(error: unknown): string {
    return this.redact(error instanceof Error ? error.message : String(error));
  }
}

/** Every configured secret string (length 8+, so short values never over-mask). */
export function secretsOf(system: Record<string, unknown> | null): string[] {
  const found: string[] = [];
  for (const path of CONFIGURED_SECRET_KEYS) {
    let value: unknown = system;
    for (const part of path.split('.')) {
      value =
        value && typeof value === 'object'
          ? (value as Record<string, unknown>)[part]
          : undefined;
    }
    if (typeof value === 'string' && value.length >= 8) found.push(value);
  }
  return found;
}

/** Redaction without configured values, for code that has no config (tests, scripts). */
export const redactPatterns = (text: string): string =>
  PATTERNS.reduce(
    (out, [pattern, replacement]) => out.replace(pattern, replacement),
    redactCredentials(text),
  );
