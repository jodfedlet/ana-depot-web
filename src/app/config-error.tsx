import type { ApiOriginProblem } from "@/core/config/env";

/**
 * Shown INSTEAD of the application when this build has no valid Spring Boot API origin (`VITE_API_BASE_URL`). A production build cannot get here (the build is
 * refused); this protects development and misconfigured preview builds from silently calling the wrong origin. No relative URL and no fallback is ever used.
 */
export function ConfigError({ problem }: { problem: ApiOriginProblem }) {
  return (
    <main id="main" className="container-page flex min-h-screen flex-col justify-center gap-3 py-16">
      <h1 className="text-h2">Configuration required · Configuration requise · Konfigirasyon obligatwa</h1>
      <p className="text-body text-ink-soft">{problem.message}</p>
      <p className="text-caption text-ink-muted">code: {problem.code}</p>
    </main>
  );
}
