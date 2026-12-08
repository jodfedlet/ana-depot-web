import { afterEach } from "vitest";

// Component tests (files with `// @vitest-environment jsdom`): unmount everything React Testing Library rendered after each test.
if (typeof window !== "undefined") {
  const { cleanup } = await import("@testing-library/react");
  afterEach(() => cleanup());
}
