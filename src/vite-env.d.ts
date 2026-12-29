/// <reference types="vite/client" />

/** Public build configuration (inlined into the bundle; never a secret). Read only through src/core/config/env.ts. */
interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_SITE_URL?: string;
  readonly VITE_ASSET_ORIGINS?: string;
  readonly VITE_AUTH_OAUTH_PROVIDERS?: string;
  readonly VITE_API_DEBUG?: string;
  readonly VITE_CHECKOUT_TEST_ORIGIN?: string;
  readonly VITE_APP_ENV?: string;
  readonly VITE_APP_RELEASE?: string;
  readonly VITE_SENTRY_DSN?: string;
  readonly VITE_ALLOW_LOOPBACK_HTTP_API?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
