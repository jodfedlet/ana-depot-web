# API testing and contract validation

The API (`../ana-depot-api`, Spring Boot 4, Java 25) has its own suite; the runner calls it through Maven (`./mvnw`), so `npm run test:api` from this repository and
`./mvnw verify` in the API repository run the same tests.

## Layers

| Layer | Tooling | Selection |
|---|---|---|
| Unit | JUnit 5, Mockito for collaborators outside the unit (never the logic under test), AssertJ | `-Ptest-unit` (every class not named `*IntegrationTest`) → `npm run test:unit` |
| Outbound HTTP | **WireMock** standing in for `api.stripe.com`: `StripeCheckoutGatewayHttpTest` (eligibility, fail-closed on 5xx, form fields and idempotency key, error mapping, no network when disabled) | unit |
| Integration | Spring Boot test, **MockMvc with the real security chain**, locally signed JWTs (not Supabase), **Testcontainers PostgreSQL 17** (one shared container, never H2), MinIO, GreenMail | `-Ptest-integration` → `npm run test:integration` |
| Everything + coverage | `./mvnw verify` with JaCoCo (`target/site/jacoco/jacoco.xml`) | `npm run test:api` (suite `api-verify`) |
| Search performance | `CatalogSearchPerformanceTest` on a generated catalog (opt-in `-Dsearch.perf=true`) | `npm run test:performance` |
| Real Cloudflare R2 | `R2RealIntegrationTest` (opt-in): needs `R2_TEST_ENABLED=true` and `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` of a dedicated **test** bucket (writes under a throwaway prefix); never the production bucket | suite `api-r2-real`, optional; reported NOT RUN without credentials |

Conventions (API `CLAUDE.md`): integration tests create uniquely named data and assert deltas, never global counts; persisted state is checked through repositories/JPA, not
only HTTP answers; protected regression tests (money, pricing, stock, reservations, payments, idempotency, outbox, authorization) are never weakened.

Notable invariants with dedicated tests: `AdminAccessMatrixIntegrationTest` walks every staff endpoint × role (deny by default); `ConcurrencyIntegrationTest` (20 buyers for 5 units,
opposite-order locks, racing payments, concurrent transitions: exactly one wins); `IdempotencyIntegrationTest`; `PaymentLedgerIntegrationTest` (append-only triggers);
`FlywayMigrationIntegrationTest` (migrations from an empty database); `ProviderIndependenceConventionTest` (plain PostgreSQL).

**Testcontainers inside a container.** When the Docker engine runs in a VM or container whose published ports are on `localhost`, set `TESTCONTAINERS_HOST_OVERRIDE=localhost`
(otherwise the datasource host becomes the bridge address and `DatasourceProfileGuard` refuses it).

## OpenAPI contract (no broker)

One consumer, one provider, one owner: a schema check gives the protection of consumer-driven contracts without a broker.

1. **Provider side, API repository** — `OpenApiContractIntegrationTest` starts the application context with springdoc enabled for that test only (it stays disabled in every
   profile and `/v3/api-docs` is denied by security), writes `target/openapi/openapi.json`, and fails when the generated operations and the documented endpoint index of
   `docs/api.md` (`<!-- endpoint-index:start -->`) differ in either direction, or when a request/response schema has no properties (a type the generator could not describe). `springdoc.use-fqn=true` keeps nested records
   with the same simple name (`Detail`) apart.
2. **Consumer side, this repository** — `testing/contract/check.mjs` (`npm run test:contract`, suite `contract`) reads the TypeScript client with the compiler API:
   every `get/post/put/patch/delete/readBytes` call in `src/lib/api/**` must match an operation (method + path, the admin prefix applied for admin clients), and every field of
   the DTO types the client reads must exist in the response schema, recursively; client enum literals must be a subset of the schema's. Output: `contract.md`/`contract.json`.
   Exit 2 when the OpenAPI document is missing (the API suite produces it).
3. **Live** — suite `contract-live`: against the running local API, the public and staff GET answers are validated against the same document.

What it caught on its first run: the client DTOs declared `availableQuantity` on public products and variants, a field the API never sends (staff-only figures never appear in
public DTOs). It was removed from the client types; the tests asserting that a public count is ignored keep doing so.

Limits: springdoc marks no field required or nullable, so the check validates presence and types of declared fields, not optionality.

## Coverage gate

`testing/coverage-gate.mjs` compares the measured coverage of the current run with the floors in `testing/coverage-thresholds.json`:

| Measure | Floor | Source |
|---|---|---|
| API line / branch / instruction / method | 93 / 76 / 92 / 94 % | JaCoCo of `./mvnw verify` (787 tests) |
| Web statements / branches / functions / lines | 34 / 30 / 25 / 35 % | Vitest V8 coverage of `src/**` (677 tests) |

Floors are the values measured on 2026-12-09 rounded down. The gate fails (exit 1) when a measurement drops below its floor and reports NOT RUN (exit 2) when a measurement is
missing. Exclusions: test files, declaration files and `src/lib/api/fixtures.ts` (test data). Nothing else is excluded.

**Honest reading.** The API exceeds the brief's targets (≥ 80 % overall, ≥ 85 % business logic). The web does not reach the 80 % business-logic target: pure logic
(`src/lib`, money, forms, policy, auth helpers) is well covered, rendered screens much less, and those screens are exercised by the browser suites instead, whose coverage
is not counted here. Raising the web floor needs component tests, not exclusions.
