# Product rules

How Ana Dépôt behaves for a customer and for the person running the shop. This describes the application. It does not describe a particular host.

## Architecture

The shop is two programs that talk over HTTP:

- **ana-depot-web** — static React (Vite) storefront and administration, French and Haitian Creole (`Kreyòl` in the language switcher).
- **ana-depot-api** — Spring Boot modular monolith. `core` holds business rules. `infra` holds JPA, HTTP, mail, and object storage. PostgreSQL is the database (Flyway migrations). Money movements are an append-only ledger. Email is written to a transactional outbox and retried. Supabase Auth issues the session; the API checks the JWT and then its own `staff_members` table. Product images go through the object-storage port (Cloudflare R2 in a real shop, any S3-compatible store locally).

The application does not contain a cloud provider's SDK or deployment scripts. Configuration is environment variables.

## Local setup

See the web `README.md` for Node, Supabase, and environment variables, and `ana-depot-api/README.md` for the API. The API needs JDK 25 and Docker (tests use Testcontainers). Do not point a non-production profile at a remote database: startup refuses a JDBC URL that is not localhost unless the `prod` profile is active.

## Orders

An order (the code says *reservation*) buys products to be delivered or picked up.

1. The customer chooses products in one currency, HTG or USD.
2. They choose home delivery (only where an active zone covers the address; the server gives the fee) or store pickup.
3. They choose a payment method the server offers: card (Stripe, only when configured), MonCash or NatCash (receipt checked by staff), cash on delivery, or cash at pickup. A redirect back from a payment page is not proof of payment.

   Paying online and ordering now to pay later (cash on delivery or at pickup) exist side by side: neither replaces the other, and cash orders need no online provider. Staff switch card, cash on delivery and cash at pickup (and MonCash/NatCash) each on its own. With every method off the shop takes no orders and says so.
4. The server checks stock, prices, the fee and guest limits, then holds the units. The order is `PENDING_REVIEW` until the shop confirms or refuses it.
5. After confirmation it is prepared, then picked up, or sent out and delivered. It is completed only once paid in full.

Delivery and cash on delivery are off until staff switch them on.

Pending orders with nothing paid expire **48 hours** after they are created (`ana.reservation.pending-review-ttl`). Expiration releases the held stock, is safe to run twice, and sends an email when the reservation has an address. The shop does not promise a review time. An unpaid pickup order that is ready expires on its pickup deadline (default three days); delivery orders and fully paid orders have none.

References look like `ANA-` plus 10 characters from an alphabet without `0`, `O`, `1`, or `I`. Older 6-character references still resolve.

### Guest limits

Without an account: at most **5 units** of one product, and at most **2** pending reservations for the same phone number. A larger quantity needs a signed-in customer. A guest reservation is not attached to an existing customer just because the phone number matches. It stays unverified until the person has an account.

### Tracking

Tracking asks for the reference and the phone number. A wrong pair gets the same message as an unknown reference. Anonymous failures are rate-limited per reference. A correct lookup does not count as a failure, and the limit is a temporary wait, not a permanent block.

## Currency

Each product has its own HTG price and its own USD price. Nothing is converted. The storefront remembers the selected currency. One reservation uses one currency. A cart that mixes the two asks the customer to choose before sending. The server rejects a mixed reservation (`mixed_currency`) and does not change prices on its own.

## Stock shown to the public

Public product, search, and category responses say Available, Low stock, or Out of stock. They do not include the number on hand. Low stock uses the seller's threshold, or `ana.inventory.public-low-stock-threshold` (default 3). The administration inventory screen still shows exact counts.

## Images

Staff request an upload, the browser sends the file to object storage, then the API checks the signature and size, re-encodes a decodable image as JPEG (long edge at most 1600 pixels), and drops EXIF and GPS data. Paths are chosen by the server. Only staff can upload or delete. Public URLs are for product images.

## Legal pages

French and Haitian Creole drafts live in the storefront: terms of sale, privacy, reservation and cancellation, pickup, returns, and cookies. They match the rules above. They are drafts. Have them read by a local adviser before a commercial opening. The launch checklist marks missing address, phone, email, hours, and pickup instructions. It does not ask the owner to write the legal pages. The app does not invent a street address or a phone number.

## Administration

Promote an administrator by giving that person's Supabase account `app_metadata.roles = ["admin"]` (trusted; the person cannot edit it); the API synchronizes it into `staff_members` when they sign in. An owner can also invite staff from the administration screens. Authorization is decided from `staff_members` (never from anything the user can edit on their own token). Every admin action is checked again by the API.

## Tests

```bash
cd ana-depot-web && npm run lint && npm run typecheck && npm test && npm run build
cd ana-depot-api && mvn test
```

`mvn test` needs Docker. Playwright Chromium journeys live in `ana-depot-web/e2e/` and run against a local API, storefront, Supabase, and MinIO. See `e2e/storefront/run.mjs`. A report of the latest run is `ana-depot-web/docs/e2e-report.md` when a run has been recorded. A failed assertion is a product failure. A skipped journey means the local stack or a seeded account was not available; it is not a pass.

## Security limits that this repository cannot close

Hosted Supabase settings (redirect allow-list, email confirmation, leaked-password protection, MFA enrollment, SMTP), real TLS and HSTS on a public hostname, and the real object-storage bucket CORS are not visible from the code. Do not treat the shop as ready for the public internet until those are checked on the host you actually use. Details: `ana-depot-api/docs/security.md`.
