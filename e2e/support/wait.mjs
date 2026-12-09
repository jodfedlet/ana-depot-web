/**
 * Condition-based synchronisation for every browser suite (docs/testing/playwright.md, "No fixed waits").
 * Nothing here waits a fixed amount of time: each helper waits for a CONDITION and stops as soon as it holds, with an upper bound so a broken page fails instead of hanging.
 *   settle(page)      the page finished what the last action started: load done, network idle, no loading placeholder (`.skeleton`, `aria-busy`), DOM quiet
 *   settleAll(pages)  the same for every open page of a suite (after an action whose effect shows in another window)
 *   until(fn)         polls a condition (an API read, a database value, a scheduler effect) until it holds or the bound passes; returns the value or null
 *   domQuiet(page)    resolves once the DOM has not changed for `quietMs` (a render finished), bounded by `maxMs`
 * The bounded polling interval inside `until` is the only timer, and it is not a wait for an outcome: it is how often the condition is re-checked.
 */
export const TIMEOUT = Number(process.env.E2E_SETTLE_TIMEOUT_MS ?? 15000);

const tick = (ms) => new Promise((r) => setTimeout(r, ms));

export async function until(fn, { timeout = 10000, interval = 100 } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    let v = null;
    try { v = await fn(); } catch { v = null; }
    if (v) return v;
    if (Date.now() > end) return null;
    await tick(interval);
  }
}

export async function domQuiet(page, { quietMs = 120, maxMs = 3000 } = {}) {
  if (!page || page.isClosed()) return;
  await page.evaluate(({ quietMs, maxMs }) => new Promise((resolve) => {
    let timer;
    const done = () => { observer.disconnect(); clearTimeout(timer); clearTimeout(cap); resolve(); };
    const observer = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(done, quietMs); });
    observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });
    timer = setTimeout(done, quietMs);
    const cap = setTimeout(done, maxMs);
  }), { quietMs, maxMs }).catch(() => {});
}

/** The second argument is accepted and ignored: it is the delay older call sites passed, kept so a call reads the same while it no longer waits for time. */
export async function settle(page, _legacyDelayIgnored) {
  if (!page || page.isClosed()) return;
  await page.waitForLoadState("load", { timeout: TIMEOUT }).catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: TIMEOUT }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector(".skeleton, [aria-busy='true']"), null, { timeout: TIMEOUT }).catch(() => {});
  await domQuiet(page);
}

export async function settleAll(pages) {
  for (const p of pages) if (p && !p.isClosed()) await settle(p);
}

/**
 * GoTrue refuses a second e-mail to one address inside its `max_frequency` window (local `supabase/config.toml`: 1 s; override with
 * E2E_GOTRUE_EMAIL_FREQUENCY_MS). Resolves once the newest message the inbox holds for `to` is older than that window: a condition on
 * the server's own rule (Mailpit receives a message after GoTrue recorded sending it, so this is never early), bounded.
 */
export async function emailWindowOpen(mailUrl, to, windowMs = Number(process.env.E2E_GOTRUE_EMAIL_FREQUENCY_MS ?? 1000)) {
  const newest = async () => {
    const list = await (await fetch(`${mailUrl}/api/v1/messages?limit=200`)).json();
    const times = (list.messages ?? []).filter((m) => (m.To ?? []).some((t) => t.Address === to)).map((m) => new Date(m.Created).getTime());
    return times.length ? Math.max(...times) : 0;
  };
  return until(async () => Date.now() - (await newest()) > windowMs + 100, { timeout: windowMs + 15000, interval: 50 });
}
