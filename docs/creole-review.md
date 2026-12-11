# Haitian Creole strings awaiting native-speaker review

**Status 2026-12-11 (no native speaker has reviewed anything yet; nothing below is approved).** An editorial check by the developer (not a substitute for a native reviewer) of every Creole string added or changed since the order model:
* One word for each thing, everywhere in the interface (counted over `src/i18n/messages/ht`): order = **kòmand** (452 uses; the older spellings *kòmann* and *rezèvasyon/rezève* no longer occur in the application, so the "kòmann vs kòmand" and "rezèvasyon vs kòmand" questions below are closed in the code and remain only for the reviewer to confirm), payment = **peman** / pay = **peye**, delivery = **livrezon**, pickup = **retrè** / "vin pran", cart = **panye**, product = **pwodwi**.
* Fixed in this pass: "le" written for "lè" (when) in five strings (the cash-at-pickup method name, the admin hold-period hint, the empty product list, two e-mail lines).
* The e-mail file still uses "rezève" in the sense of *set aside / held for you* ("pwodwi w yo pa rezève pou ou ankò" = the goods are no longer held for you). That is stock language, not the old "reservation" product wording; the reviewer should say whether a plainer phrase reads better.
* Distinctions the interface relies on, to be confirmed: **pending payment** ("Pa peye" / "Pou peye lè w resevwa kòmand lan"), **paid** ("Peye nèt"), **partly paid** ("Peye yon pati"), **payment failed** ("Peman an echwe"; and "Kòmand anrejistre, peman an pa fèt" when the order exists but nothing was paid), **order received** ("Resevwa"), **order placed** ("Kòmand pase" in the history — could read as "order past"; the confirmation page says "Kòmand ou anrejistre"), **ready** ("pare"), **out for delivery** ("sou wout"), **delivered** ("livre"), **delivery failed** ("Livrezon an pa reyisi").
* Formal/familiar address ("ou" throughout) and "disponib" vs "ki disponib" are still open questions for the reviewer.

Every `ht` string is written carefully but **no native speaker has reviewed them yet** (README, "Decisions needed"). Strings below were supplied as an *initial translation* and are
specifically flagged in code with `NATIVE REVIEW REQUIRED`. Review before production.

## Homepage hero (`src/i18n/messages/ht/store.ts`, `home.hero.*`)
| Key | Text |
|---|---|
| eyebrow | FÈ REZÈVASYON SOU ENTÈNÈT · VIN RANMSE NAN MAGAZEN AN |
| title | Tout sa w bezwen. Nan kèk klik sèlman. |
| description | Dekouvri anpil kalite pwodwi, fè rezèvasyon w fasil sou entènèt epi vin pran kòmann ou nan magazen an. Achte an detay oswa an gwo, selon sa ki disponib. |
| primary | Dekouvri pwodwi yo |
| secondary | Gade kategori yo |

Points for the reviewer: "kòmann" (here) vs "kòmand" used elsewhere in the app for *order/reservation* — pick one spelling; "rezèvasyon" vs "rezève" used elsewhere; "an detay / an gwo" for retail/wholesale.

## Online payment with Stripe (`ht/customer.ts` `onlinePay.*`, `paymentMethod.stripe_checkout`, `reserve.pickup.payIntro`; `ht/api.ts` online payment codes; `ht/admin-live.ts` `adminPay.*`; `ht/store.ts` `cart.noOnlinePayment`, `product.payAtStore`, FAQ payments)
NATIVE REVIEW REQUIRED. Wording given by the business owner (used as supplied): "Peye lè w vin pran kòmann lan", "Peye sou entènèt", "Peman an sekirite ak Stripe", "Peman an pa fini",
"Rezèvasyon ou a toujou la", "N ap verifye peman an", "Peman an konfime". Everything else in these groups was written by the assistant and is unreviewed: confirmation / failure /
expiry sentences, the explanation that each currency is paid separately, the staff notes (no refund, do not mark as paid), and the reworded "you are not asked to pay now" lines that
replaced the former "no online payment" statements (those would be false once Stripe is switched on).
Points for the reviewer: "kòmann" (as supplied in the pay-at-pickup label) vs "kòmand" elsewhere; "debite" (to debit), "ranbousman" (refund), "tantativ" (attempt), "sesyon" (session).

## Payment messaging (capability-aware wording; `ht/store.ts`, `ht/customer.ts`, `ht/seo.ts`, `ht/admin-ops.ts`)
NATIVE REVIEW REQUIRED. Written by the assistant from the agreed French copy (no Creole text was supplied). Two variants exist for each sentence that depends on payment availability: the plain one (pay at the store only) and a `...Both` one (card online or at the store).
Keys: `announcement.message/messageBoth/messageClosed`, `home.benefits.reserveText/payTitle/payText/payTitleBoth/payTextBoth/wholesaleText/trackText`, `cart.noOnlinePayment(Both)`, `product.payAtStore(Both)`, `info.howSteps.s2/s5(Both)/payments(Both)`,
`reserve.pickup.payIntro(Both)/cardName/cardDesc/cardWhenReady`, `reserve.review.t4(Both)`, `reserve.confirmation.n4(Both)`, `track.detail.payAtStore(Both)`, `statusDescription.ready_for_pickup`, `onlinePay.atPickupText/temporarilyUnavailable`, `seo.infoHowDescription`, `admin.*.paymentsText`.
Points for the reviewer: "peye ak kat" vs "peye sou entènèt ak kat" (pay by card / pay online by card); "Peye jan w vle" (Pay as you wish) as the title of the combined option; "disponib" vs "ki disponib yo" ("depending on available options"); whether "magazen an" or "boutik la" is preferred in customer text (the admin text uses "boutik").

## Customer e-mails (`ana-depot-api/src/main/resources/email/messages_ht.properties`)
NATIVE REVIEW REQUIRED. Written by the assistant from the agreed French wording: subjects, titles, introductions and labels of the ten customer e-mails (reservation received, accepted, refused, ready, collected, cancelled, expired; payment received, failed; checkout expired), the section labels (items, totals per currency, balances, pickup, payments), unit names, rejection reasons and the footer.
Points for the reviewer: formal vs familiar address ("ou" throughout), "rezèvasyon" vs "kòmand", the three payment method names ("kat sou entènèt", "lajan kach nan magazen an"), the phrase for "balance still to pay" ("sa ki rete pou peye"), "pare pou pran" for "ready for pickup", and whether the greeting "Bonjou {name}," suits a formal transactional message.

## Review pack for the native reviewer (generated, complete)
`docs/creole-review-pack.csv` lists **every** Creole string of the application and of the customer e-mails (2,886 strings on 2026-12-11: store, customer, admin, API messages, PWA, SEO, and the
e-mail bundles) next to its French source, with empty columns `creole_correction`, `status` (OK / CHANGE / QUESTION) and `reviewer_note`. It is generated, not hand-written:
`npx tsx scripts/creole-review-pack.ts > docs/creole-review-pack.csv` (re-run after any wording change). No string is missing a Creole text.

How an approved correction is applied (no correction has been approved yet, so none has been applied): a developer edits the string in `src/i18n/messages/ht/*.ts` or
`ana-depot-api/src/main/resources/email/messages_ht.properties`, keeps every `{placeholder}` identical (the unit test `i18n` fails otherwise), runs `npm test` and the browser suites,
and re-exports the pack so the reviewer sees the current text. Unresolved spelling choices the reviewer must settle once for the whole product are the "Points for the reviewer"
above (for example `kòmann` / `kòmand`, `rezèvasyon` / `rezève`).
