/**
 * Sprint 30 T30-2 — Privacy redactor.
 *
 * Pure functions, deterministic. Runs BEFORE any mining operation.
 * Privacy boundary: no PII, secrets, or filesystem paths reach the insight store.
 *
 * redactPaths:   /home/<user>/... → ~/..., /Users/<user>/... → ~/..., /root → ~
 * redactSecrets: Anthropic keys, AWS keys, GitHub tokens, JWTs, generic hex blobs ≥32 chars
 * redactPII:     email addresses, IPv4 addresses
 * redactAll:     applies all three in sequence (paths → secrets → PII)
 */

/**
 * Replace absolute user home paths with `~`.
 * Handles /home/<user>, /Users/<user>, and /root.
 */
export function redactPaths(text: string): string {
  return text
    .replace(/\/home\/[^/\s]+/g, '~')
    .replace(/\/Users\/[^/\s]+/g, '~')
    .replace(/\/root/g, '~')
}

/**
 * Redact common secret patterns: API keys, tokens, JWTs, hex blobs.
 * Preserves enough prefix to identify the key type for debugging.
 */
export function redactSecrets(text: string): string {
  return (
    text
      // Anthropic API keys (sk-ant-...)
      .replace(/sk-ant-[A-Za-z0-9_-]{20,}/g, 'sk-ant-***REDACTED***')
      // AWS access key IDs
      .replace(/AKIA[A-Z0-9]{16}/g, 'AKIA***REDACTED***')
      // GitHub personal access tokens (ghp_) and server tokens (ghs_)
      .replace(/gh[ps]_[A-Za-z0-9]{36}/g, 'gh*_***REDACTED***')
      // JWTs: three base64url segments separated by dots
      .replace(/eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '***JWT-REDACTED***')
      // Generic hex blobs ≥32 chars (likely keys/hashes)
      .replace(/\b[a-f0-9]{32,}\b/gi, '***HEX-REDACTED***')
  )
}

/**
 * Redact personally identifiable information: emails and IPv4 addresses.
 */
export function redactPII(text: string): string {
  return (
    text
      // Email addresses
      .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '***EMAIL-REDACTED***')
      // IPv4 addresses
      .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '***IP-REDACTED***')
  )
}

/**
 * Apply all redactions in sequence: paths → secrets → PII.
 * Ordering matters: path redaction first avoids path segments matching PII patterns.
 */
export function redactAll(text: string): string {
  return redactPII(redactSecrets(redactPaths(text)))
}
