# Product model: catalog, pricing, stock and money

Moved out of the README so the README can stay a setup-and-operations guide. The rules below are unchanged; the open business decisions are tracked in
[`../../ana-depot-api/docs/decisions.md`](../../ana-depot-api/docs/decisions.md) (the authoritative register, with status), not here.

## Catalog, pricing and stock model
- **Categories define attributes** (`AttributeDef`: select / text / number, required, filterable, usable as a variant axis). The product form,
  the PDP specification table and the catalog filters are all generated from them — no product field is hardcoded to a category.
- **Products** have a selling unit (unit, pair, pack, box, set, meter, kilogram), images (upload, primary, reorder, remove), optional variants
  (own SKU / price / stock), lifecycle `draft → active ↔ inactive` (publishing re-validates; only `active` is visible and reservable).
- **Currencies (confirmed: HTG and USD at launch)**: every product has an explicit currency (`pricing.currency`). Retail, sale, wholesale tiers
  and variant prices all share it. There is **no exchange rate and no conversion anywhere**: amounts of different currencies are never added,
  compared or merged. Cart and reservations keep **one total per currency**; a payment is recorded in the currency it was received in and settles
  only that currency's balance (`balances()` in `lib/reservations/workflow.ts`). Money is always displayed with its ISO code ("1 800,00 HTG",
  "28,50 USD"). The catalog can be filtered by currency; price ranges need a selected currency; price sorting is grouped by currency. The admin list
  has no sort by amount for the same reason. The seller picks the currency when creating a product (`market.defaultProductCurrency` only pre-selects it).
- **Pricing**: retail price, optional sale price, minimum order quantity, optional **per-product wholesale tiers** ("from N units, price P"). Tiers are
  validated (ascending quantities, falling prices, below the base price). Variants with their own price scale the tiers proportionally.
  The product page, cart and reservation lines show the price that applies to the chosen quantity and how many more units unlock the next tier.
  The "wholesale" thresholds are never hardcoded.
- **Stock**: `available = on hand − reserved`. Reserved = open reservations (pending, confirmed, ready); rejecting/cancelling/expiring releases them;
  **collecting** deducts physical stock with a `sale` movement. Adjustments are movements with a reason. Low-stock only exists when the seller sets a
  threshold on the product. Products can be "not tracked" (manual availability).
- Code: `src/lib/catalog/*` (pure helpers), `src/lib/admin/*` (pure form logic, tested), `src/lib/api/admin/*` (staff API), `src/features/admin/{products,categories}`.

## Data, sign-in and verification
| What | How |
|---|---|
| Catalog, stock, reservations, payments, customers, reports, pickup settings | Real API (`/api/v1/**`); nothing is stored in `localStorage` except the cart |
| Sign-in / sign-up / recovery | Real Supabase Auth; without configuration every auth screen says "not configured" |
| Staff access | Supabase session **and** `staff: true` from `GET /api/v1/me`; the backend authorizes each `/api/v1/admin/**` call |
| Browser verification | `npm run e2e:storefront`, `npm run e2e:admin` against a LOCAL stack (local Supabase + MinIO standing in for R2): see `e2e/*/README.md`. Hosted Supabase and real Cloudflare R2 are NOT covered |

## Money contract (for the API)
Java: monetary amounts must be `BigDecimal` (never `float`/`double`) with an ISO 4217 code stored next to every amount (price, reservation line, payment).
Totals are computed per currency, after validating that the lines being summed share it. The frontend contract is integer **minor units** + code
(`Money` in `src/lib/money.ts`); HTG and USD both have 2 minor digits. Reservations must snapshot unit, quantity, applied unit price, currency,
applied wholesale tier and line total (the API does).

