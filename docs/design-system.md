# Ana Dépôt — design system

Art direction: **a well-run depot**. A general-merchandise store where you order, then collect at a counter: clear signage, ruled lists, price labels and a
pickup ticket. Small on purpose. Tokens live in one place, `src/styles/globals.css` (`@theme`); components use the token names, never raw hex.
Rebranding = editing that block plus `src/components/layout/wordmark.tsx` and `src/config/site.ts` (then `node scripts/generate-pwa-icons.mjs`).

## Principles
1. **Structure comes from rules and space, not boxes.** A heading sits on an ink rule; list items are separated by hairlines. A bordered white sheet is for
   something that is one object (a table, a form step, a ticket), not for every section.
2. **Each colour has one job.** Teal acts, terracotta is a reduced price, ochre is buying in quantity, status colours are statuses.
3. **Real things only.** The store's photographs, names and prices from the API. No invented stock, claims, reviews, hours or policies.
4. **Words carry state.** Status is never colour alone: icon and label always.
5. **No decoration for its own sake.** No gradients, glows, halo rings, floating blobs, slogans or eyebrow text above every heading.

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
**Bricolage Grotesque** (`font-display`: headings, figures) and **Geist** (interface), both self-hosted.

| Utility | Use |
|---|---|
| `text-display` | home headline only |
| `text-h1` | page title (storefront) |
| `text-h2` | section title; admin page title (`sm:text-[2rem]`) |
| `text-h3` | block title |
| `text-body` / `text-label` / `text-caption` | 16 / 14 / 13px |
| `text-price`, `text-figure` | amounts and counts, tabular numerals |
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
- **Own photographs only.** Three or more photographed products make the home hero (name and price from the API); a category with a photograph shows it.
- **No staged imagery.** Without photographs the home hero is the three-step order slip (`features/home/steps.tsx`), a category is its name on a painted colour,
  and a product shows the depot door with its initial and "photo coming" (`NoPhoto` in `components/ui/product-image.tsx`). A photograph that fails to load, and the
  small thumbnails (search, order lines, admin lists), show the plain door (`public/sample/placeholder.svg`), with no claim that a photograph is on its way.
  Never a picture of goods the store may not sell, no stock photography.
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
| `ProductCard` | borderless: picture, badges flush left, quick add on the picture, name, price, ochre wholesale tag, availability dot. Every optional field may be absent; the whole card is one stretched link |
| Product gallery | thumbnails beside the picture on `lg`, below it otherwise; full width on phones |
| `Price`, `MoneyText` `MoneyTotals` `MoneyRows` | always an ISO code; one line per currency, never a sum or a conversion |
| `PriceTiersTable`, `QuantityStepper`, `OrderLines` | quantity pricing with the active row marked |
| `EmptyState` `ErrorState` `Skeleton` `ApiErrorState` | arched icon tile; errors show a localized message and optional reference only |

## Page anatomy
- **Header**: optional announcement · utility strip on `lg` (order tracking, currency, language; kept before the brand row so language is reached early by
  keyboard) · mark, wide search, account, cart · departments row (all, new, wholesale in ochre, categories). Phones: brand row scrolls away; menu, search and cart stay.
- **Home**: hero on deep teal (headline, actions, facts, beside the order slip) → ordering-closed notice when pickup is off → departments → newest products →
  reductions (only when there are some) → one collection per category → buying in quantity → where to collect.
- **Catalog**: title on a rule → filters beside the grid. **Product**: gallery and purchase column from `md`; description, specifications and pickup below.
- **Cart / reservation**: ledger lines or form steps beside a ticket summary. **Account**: one column with tabs; orders show their progress.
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
