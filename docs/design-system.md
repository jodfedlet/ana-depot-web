# Ana Dépôt — design system

Art direction (revised 2026-12-11): **a well-run depot that sells online** — an editorial storefront. Deep teal and warm ivory, a restrained terracotta,
a serif for the large headings (Fraunces) and a plain sans for the interface (Geist); photographs lead the home page, sections change composition from one
to the next, and white space is part of the design. The shop is an online store (pay online or pay on receipt, delivery or pickup), never a reservation page. Tokens live in one place, `src/styles/globals.css` (`@theme`); components use the token names, never raw hex.
Rebranding = editing that block plus `src/components/layout/wordmark.tsx` and `src/config/site.ts` (then `node scripts/generate-pwa-icons.mjs`).

## Principles
1. **Structure comes from rules and space, not boxes.** A heading sits on an ink rule; list items are separated by hairlines. A bordered white sheet is for
   something that is one object (a table, a form step, a ticket), not for every section.
2. **Each colour has one job.** Teal acts, terracotta is a reduced price, ochre is buying in quantity, status colours are statuses.
3. **Real things only.** The store's photographs, names and prices from the API. No invented stock, claims, reviews, hours or policies.
4. **Words carry state.** Status is never colour alone: icon and label always.
5. **No decoration for its own sake.** No emoji, generic gradients, glows, blobs or drawn illustrations standing in for identity. The one gradient is the dark
   foot of a photograph that carries text, so the text stays legible. Small uppercase kickers (`text-kicker`) open the editorial home sections only.

## Brand mark
`BrandMark` / `Wordmark` (`components/layout/wordmark.tsx`): an arched depot door with a parcel. `tone="light"` on deep surfaces. The same drawing
generates the PWA icons, favicon and offline page.

## Colour
| Role | Token | Value |
|---|---|---|
| Page | `canvas` | `#f8f5ee` |
| Sheets, inputs, drawers, tickets | `surface` | `#ffffff` |
| Quiet bands, image wells | `sand-50/100/200` | `#f2ede3` `#eae3d5` `#dcd2bf` |
| Backdrop of the still lifes | `studio` | `#eed3ad` |
| Text | `ink` / `ink-soft` / `ink-muted` | `#16201e` / `#46504d` / `#5c6460` |
| Rules | `line` / `line-strong` | `#e2dbcc` / `#c3b9a4` |
| Actions, links, focus | `brand-600/700/800` | `#14574f` `#0f4640` `#0b3732` |
| Deep surface (footer, admin sidebar, auth panel) | `brand-900` | `#072622` |
| Reduced price | `accent-600/700`, `accent-50` | `#b5441b` `#96370f` |
| Wholesale / quantity price | `ochre-100`, `ochre-800` | `#f5e1a8` `#5f4300` |
| Feedback | `success-* warning-* danger-* info-*` (`-bg`, `-fg`) | see CSS |

Keep **one `@theme` block** (the shadcn aliases used by the auth block live in it too). Deep-surface containers add `on-deep` so the focus ring is light.

## Type
**Fraunces** (variable, optical size; `font-display`: large headings, the brand name, figures of the cart and order) and **Geist** (interface), both self-hosted
through `@fontsource-variable` (imported in `src/main.tsx`).

| Utility | Use |
|---|---|
| `text-display` | home headline only |
| `text-h1` | page title (storefront) |
| `text-h2` | section title; admin page title (`sm:text-[2rem]`) |
| `text-h3` | block title |
| `text-body` / `text-label` / `text-caption` | 16 / 14 / 13px |
| `text-price`, `text-figure` | amounts and counts, tabular numerals |
| `text-kicker` | the short uppercase line above an editorial home section |
| `text-eyebrow` | column heads and labels above a figure; rare |

Form controls are 16px (no iOS zoom).

## Shape, depth, motion
Nearly square: `rounded-control` 4px, `rounded-card` 6px, `rounded-panel` 10px. Pills only for counts. `shadow-raised` / `shadow-float` are for layers above
the page (drawers, toasts, suggestions, the hero's overlapping slip), not for resting content.
Motion: image zoom on hover (≤ 5 %), `.enter` / `.enter-settle` and `features/home/reveal.tsx` only under `prefers-reduced-motion: no-preference`; content
already on screen is never hidden. No animation library.

## Layout
`container-page`: max 1360px, gutters 16 / 24 / 40px. Tailwind breakpoints (`sm 640 · md 768 · lg 1024 · xl 1280`), mobile first. Checked at
1440, 1280, 1024, 768, 390 and 360px. A body narrower than the page is left-aligned under its header (`container-page` outside, `max-w-*` inside);
only single-object pages (ticket, account, confirmation) are centred.

## The ticket
`.ticket` + `.ticket-tear` (a white slip with a perforation and two notches): what the customer takes to the counter. Used for the reservation status
(`ReservationStatusPanel`), cart and reservation summaries and the tracking form. `--ticket-bg` must match the colour behind it. The styles are in
`@layer components`, so utilities such as `lg:sticky` placed beside `.ticket` still apply. Do not use it as a generic card.

## Imagery
- **Products are shown by their own photographs, always.** A product card, a product page, a category tile and an offer use the store's pictures from the
  API; a category without its own picture borrows the newest picture of one of its products. A product without a picture, or whose photograph fails to load, shows `NoPhoto` (`components/ui/product-image.tsx`): the product's initial in
  the display serif inside the arched door of the brand mark, on warm sand — a deliberate label, sized by container units so it works from a 64 px order line to a
  product page, never a "photo coming soon" promise and never a borrowed picture. On the product page a picture-less article gets a short frame (`stage`: a 16:9
  band on phones, 5:4 beside the purchase column), not a portrait-sized empty rectangle.
- **Editorial photographs** (`src/assets/editorial/`, named only in `src/features/home/editorial.ts`, credits in `CREDITS.md`) are lifestyle and place pictures for the
  hero, "how ordering works", wholesale (`supplies`, drainage pipes), pickup and the empty-catalog home page. They are decorative (`alt=""`), never stand for a
  product and never appear where a product is expected. A small share shows building and home-improvement supplies (`supplies`, `paint`, `workshop`):
  that is one part of general merchandise, never the identity of the store; every category keeps its own photographs, and photographs with a stock-site
  watermark or a third-party brand are not used. They are public-domain placeholders: replace them with the store's own photographs (same names and
  sizes, 480 and 960 px wide WebP) before launch.
- **Sparse shelves.** One to three products are laid out as rows (`ProductGrid`), never as a mostly empty grid; the departments block appears from two categories.

## Components
| Component | Notes |
|---|---|
| `Button` / `ButtonLink` | `primary` (act), `ink` (header, hero, wholesale), `secondary`, `outline`, `ghost`, `danger` (outlined; destructive actions always confirm), `accent` (publish), `inverse`, `inverseGhost`; `sm md lg card`; `loading`. `cn` does not merge classes: add a variant instead of overriding colours. |
| Icon button | square, ≥ 44px, `aria-label` required |
| `TextField` `PasswordField` `SelectField` `TextAreaField` `Checkbox` | label, hint, error wired with `aria-describedby` / `aria-invalid`; `focusFirstInvalid()` after a failed submit. Radios are native inputs inside a `fieldset`. |
| Search | ARIA combobox (`features/search/search-box.tsx`); admin lists use a labelled search input with a leading icon |
| Tabs | underline: 3px bar under the current item (catalog categories, account, admin status and report tabs) |
| `Badge` | tones `neutral brand accent success warning danger info`; status badges add an icon (`ReservationStatusBadge`, `PaymentStatusBadge`) |
| `ReservationProgress` | the four stages of the server's status; rejected, cancelled and expired show none. Decorative: the badge and sentence say it in words |
| Tables | hairline rows, ink rule under the head, horizontal scroll inside their own focusable frame; cards below `md` |
| Cards | `Panel` (titled sheet). Prefer a ruled section |
| `Drawer` | native `<dialog>`, `side` = left, right, top, bottom, center (dialogs and confirmations) |
| Dropdown / popover | admin top bar; no tooltip component: labels are visible, `title` only repeats an accessible name |
| `useToast` | polite live region |
| `Breadcrumbs`, pagination, filters | `PageHeader` + `Breadcrumbs`; numbered pagination; ruled filter sidebar on `lg`, drawer below; active filters as removable chips |
| `ProductCard` | photo-first, borderless: a square photograph (second photo on hover when there is one, gentle zoom), badges top-left (sale %, new, sold out), ONE action chip on the photo (add, choose options, or "buy in USD/HTG" when the selected currency has no price; none when sold out), then category kicker, name (stretched link), price, ochre wholesale line, the API's availability with a dot (in stock, low stock, preorder; sold out is on the photograph). `ProductGrid` is always a grid, never wide rows, and its columns follow the NUMBER of products as well as the width: 1–2 → two generous columns capped at `max-w-3xl` (`capped={false}` when the page already sizes the column), 3 → three, more → 2 / 3 / 4 columns full-width or 2 / 3 beside the catalog filters (`density="aside"`); `trim` (home shelves only) hides the last cards that would leave a row half empty at the current width |
| Product gallery | thumbnails beside the picture on `lg`, below it otherwise; full width on phones |
| `Price`, `MoneyText` `MoneyTotals` `MoneyRows` | always an ISO code; one line per currency, never a sum or a conversion |
| `PriceTiersTable`, `QuantityStepper`, `OrderLines` | quantity pricing with the active row marked |
| `EmptyState` `ErrorState` `Skeleton` `ApiErrorState` | arched icon tile; errors show a localized message and optional reference only |

## Page anatomy
- **Header**: optional announcement · utility strip on `lg` (order tracking, currency, language; kept before the brand row so language is reached early by
  keyboard) · mark, wide search, account, cart · departments row (all, new, wholesale in ochre, categories). Phones: brand row scrolls away; menu, search and cart stay.
- **Home** (a shop, not an explainer; redesigned 2026-12-11 for product discovery): a short deep-teal hero (message, "shop now", wholesale) beside three of the
  newest products with a photograph, each a link with its price (the four editorial department windows only while fewer than three exist; a short strip on
  phones) → shop by category (small arches + an "all products" arch; from two categories) → new arrivals (up to 8, 2 / 3 / 4 columns) → most ordered (API
  `popular`, ranked 1–4; four or more, not all already shown) → offers (reduced prices among the products the page already received; the API has no sale
  filter, so the copy says "a selection" and there is no "see all") → category collections (the largest categories with four or more products; banner beside
  four cards on desktop, a row above them below `lg`; only when the catalog is larger than the new arrivals) → more to discover (the next newest, four or
  more) → wholesale (deep-teal panel with a real quantity price table beside up to three wholesale products) → one slim store band. Every shelf comes from
  `HOME_DISCOVERY_QUERY` (one newest page shared with the hero), `popular`, `wholesale` or `homeCategoryQuery` (shared with the category tiles), and hides
  itself when the catalog cannot fill it. Rows are trimmed (`trimClass`) so none ends half empty; a shelf of one to three products ends with the deep-teal
  "whole catalog" panel filling the row (`Spotlight`). The editorial wall is only shown while the catalog is empty. No ordering explainer and no availability
  notice on the home page: a way of receiving or paying that is off is simply not presented, and the checkout offers what is available.
- **Footer**: brand and store address → payment methods (online / on receipt, as offered) and delivery/pickup → shop, orders, help links → language.
- **Collections** (`/products?sort=newest`, `/products?wholesale=1`, `/products?sort=popular`) and a category open on a banner (photograph beside the title).
  "Most ordered" is the API's `popular` sort (only products ordered in the last 90 days in orders that stood, most units first); the home "Popular" shelf needs
  four such products and hides itself when all four are already in "new arrivals".
- **Catalog**: title on a rule → filters beside the grid. **Product**: gallery and purchase column from `md`; "Add to cart" (primary) and "Buy now" (`ink`) together, repeated in the sticky bar on phones (not for a sold-out article); a product without a photograph gets a short frame on phones (`stage` ratio); a block saying how to pay
  and how to receive (only what the server offers); description and specifications below.
- **Cart / checkout**: ledger lines or form steps beside a ticket summary; the cart never carries a store-availability notice and leads to checkout. Checkout offers only the ways of receiving and paying the server lists (one way is preselected); with none, the receiving step says so in one neutral line and nothing can be sent. **Account**: one column with tabs; orders show their progress.
- **Auth**: `AuthShell` = deep panel + the Supabase card without a box (see `docs/authentication.md`); the card comes first on phones.

## Administration
Same tokens, denser. Deep sidebar grouped *Today / Catalog / Customers / Store* (drawer below `lg`), 56px top bar, `AdminPageHeader` on every screen.
The dashboard answers in order: what is open now → what needs action → stock and recent orders, pickup readiness → figures for a chosen period.
Reservation detail puts status, progress and the allowed actions first. Product forms are ruled two-column sections with a fixed save bar. Settings are
ruled rows with a status badge. Status tones are fixed (`reservationStatusTone`). Money is one figure per currency; order value, money received and
balance are separate, labelled measures. The administration shows real data only.

## Language and accessibility
No literals in components (`src/i18n`). Layouts must survive Haitian Creole and English; never truncate a status. One `<h1>` per page, landmarks, skip link,
visible focus, ≥ 44px targets on touch, `aria-live` for toasts and cart feedback, reduced motion respected, native dialogs.
