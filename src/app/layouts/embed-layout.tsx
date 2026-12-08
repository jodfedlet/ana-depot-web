import { Outlet } from "react-router";

/** Storefront content meant to be framed by a site listed in EMBED_ALLOWED_ORIGINS (frame-ancestors set by the host's `_headers`). No site chrome. */
export function EmbedLayout() {
  return (
    <main id="main" className="bg-canvas">
      <Outlet />
    </main>
  );
}
