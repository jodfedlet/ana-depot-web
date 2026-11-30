/**
 * Order terms. The legal TEXT is written by the business; the owner publishes its version label (and optionally where to read it) in the administration (Store settings > Order
 * conditions). The BACKEND is the source of truth: `GET /api/v1/store/policies` says whether terms are published, and the server refuses an order that does not accept published terms.
 * When none are published nothing is asked of the customer and ordering is never blocked.
 */
export interface TermsConfig { version: string; url: string | null }

export function readTermsConfig(env: { version?: string; url?: string }): TermsConfig | null {
  const version = env.version?.trim();
  if (!version) return null;
  const raw = env.url?.trim();
  // a local path ("/info/terms") or an https URL; "//host" and "/\\host" are protocol-relative tricks to another site and are refused
  const url = raw && ((/^\/(?![/\\])/.test(raw)) || /^https:\/\//i.test(raw)) ? raw : null;
  return { version, url };
}
