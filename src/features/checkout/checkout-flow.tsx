import { ChevronDown, ShoppingBag, Store, Truck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { Alert } from "@/components/ui/alert";
import { ApiErrorState } from "@/components/ui/api-error";
import { Button, ButtonLink } from "@/components/ui/button";
import { Checkbox, SelectField, TextField } from "@/components/ui/field";
import { OrderLines } from "@/components/ui/order-lines";
import { MoneyTotals } from "@/components/ui/price";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { dialCodes, market } from "@/config/market";
import { Link } from "@/components/navigation/link";
import { useAppRouter } from "@/components/navigation/use-app-router";
import { useLText, useLocale, useT } from "@/i18n/provider";
import { useCartCheck } from "@/lib/api/cart-check";
import { useCheckoutQuote } from "@/lib/api/checkout-quote-hooks";
import { minorToDecimal } from "@/lib/api/decimal";
import { useDeliveryInfo } from "@/lib/api/delivery-hooks";
import { apiErrorKey, fieldProblems, isUncertainOutcome, problemOf } from "@/lib/api/errors";
import { startCardPayment } from "@/lib/api/online-payments";
import { usePickupView } from "@/lib/api/pickup-hooks";
import { newIdempotencyKey, submitReservation, type ReservationRequest } from "@/lib/api/public";
import { useTermsPolicy } from "@/lib/api/terms-hooks";
import { loginPath } from "@/lib/auth/paths";
import { useSession } from "@/lib/auth/use-session";
import { departmentNames, type FulfillmentMethod } from "@/lib/delivery/types";
import { byPaymentTiming, isPayLater, methodLabelKey, offeredMethods, orderPaymentField, selectedMethod, type CheckoutMethod } from "@/lib/payments/methods";
import { useOnline } from "@/lib/pwa/store";
import { rememberAccess, rememberSubmitted } from "@/lib/reservations/access-store";
import { clearPending, keyFor } from "@/lib/reservations/pending-submit";
import { setBuyNow, useBuyNow } from "@/lib/stores/buy-now";
import { useCart } from "@/lib/stores/cart-store";
import { cartSubtotals } from "@/lib/cart";
import { type Errors, focusFirstInvalid, isBlank, isValidEmail, isValidPhone } from "@/lib/validation";
import { MethodIcon } from "@/features/payments/method-icon";
import { OrderingClosedNotice } from "@/features/reservations/ordering";
import { PickupInfo, SectionCard } from "@/features/reservations/shared";
import { Stepper } from "@/features/reservations/stepper";
import { ChoiceCard } from "./choice-card";
import { DeliveryForm, DeliveryVerdict, emptyAddress, type AddressDraft, type AddressErrors } from "./delivery-form";
import { OrderSummary } from "./order-summary";

interface Contact { firstName: string; lastName: string; dialCode: string; phone: string; email: string }
type ContactErrors = Errors<keyof Contact>;
type StepId = "contact" | "fulfillment" | "payment" | "review";
const stepIds: StepId[] = ["contact", "fulfillment", "payment", "review"];

/** Server codes that are about the address or the delivery: the customer is sent back to that step. */
const DELIVERY_CODES = new Set(["delivery_fee_changed", "delivery_unavailable", "delivery_zone_paused", "delivery_outside_area", "delivery_currency_unavailable", "delivery_minimum_not_reached", "address_invalid", "pickup_disabled", "pickup_not_configured"]);
const PAYMENT_CODES = new Set(["payment_method_required", "payment_method_unavailable", "online_payment_unavailable", "currency_not_available_online"]);

/**
 * Checkout: who you are, how you receive the order, how you pay, then a last look. Fees, totals, which fulfillments exist and which payment methods apply are all the
 * server's answers; the browser sends what was chosen and the fee it SHOWED, never a price. One order per attempt (Idempotency-Key), in one currency.
 */
export function CheckoutFlow() {
  const t = useT();
  const locale = useLocale();
  const lt = useLText();
  const router = useAppRouter();
  const cart = useCart();
  const online = useOnline();
  const { session } = useSession();
  const buyNow = useBuyNow();
  const wantsBuyNow = useSearchParams()[0].get("buy") === "now";
  const direct = wantsBuyNow && !!buyNow;
  const lines = direct ? [buyNow] : cart.lines;
  const pickup = usePickupView();
  const delivery = useDeliveryInfo();
  const check = useCartCheck(lines);
  const policy = useTermsPolicy();
  const terms = policy.terms;

  const [step, setStep] = useState<StepId>("contact");
  const [contact, setContact] = useState<Contact>({ firstName: "", lastName: "", dialCode: market.defaultDialCode, phone: "", email: "" });
  const [errors, setErrors] = useState<ContactErrors>({});
  const [fulfillmentChoice, setFulfillmentChoice] = useState<FulfillmentMethod | null>(null);
  const [address, setAddress] = useState<AddressDraft>(emptyAddress);
  const [addressErrors, setAddressErrors] = useState<AddressErrors>({});
  const [methodChoice, setMethodChoice] = useState<CheckoutMethod | null>(null);
  const [methodError, setMethodError] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [ackError, setAckError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [placed, setPlaced] = useState(false);
  const [submitError, setSubmitError] = useState<string>();
  /** The request left the browser and no answer came back: it may or may not have been recorded. Retrying with the SAME key is safe. */
  const [uncertain, setUncertain] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const addressRef = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);

  const pickupOpen = pickup.view?.status === "available";
  const deliveryOpen = delivery.info?.enabled === true;
  // "Loading" means no answer yet. A background refresh keeps the last one on screen: swapping it for a placeholder remounts the closed-store notice, which asks again, without end.
  const pickupUnknown = pickup.loading && !pickup.view;
  const deliveryUnknown = delivery.loading && !delivery.info;
  const fulfillment: FulfillmentMethod | null =
    fulfillmentChoice === "delivery" && deliveryOpen ? "delivery"
    : fulfillmentChoice === "pickup" && pickupOpen ? "pickup"
    : deliveryOpen && !pickupOpen && !pickupUnknown ? "delivery"
    : pickupOpen && !deliveryOpen && !deliveryUnknown ? "pickup"
    : null;

  const requestLines: ReservationRequest["lines"] = lines.map((l) => ({ productId: l.productId, variantId: l.variantId, quantity: l.quantity, currency: l.unitPrice.currency }));
  const subtotals = cartSubtotals(lines);
  const mixedCurrency = subtotals.length > 1;
  const placeKnown = address.department !== "" && !isBlank(address.commune);
  const askable = lines.length > 0 && !mixedCurrency && !placed && (fulfillment === "pickup" || (fulfillment === "delivery" && placeKnown));
  const priced = useCheckoutQuote(askable
    ? { lines: requestLines, ...(fulfillment === "delivery" ? { delivery: { department: address.department, commune: address.commune.trim(), locality: address.locality.trim() || undefined } } : {}) }
    : null);
  const quote = priced.quote;
  const methods = fulfillment && quote ? offeredMethods(quote.paymentMethods, fulfillment) : [];
  const method = selectedMethod(methodChoice, methods);
  const deliveryReady = fulfillment === "delivery" && quote?.delivery?.status === "AVAILABLE" && !isBlank(address.street);
  const fulfillmentReady = fulfillment === "pickup" || deliveryReady;

  // Move focus to the step heading whenever the step changes
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    headingRef.current?.focus();
  }, [step]);

  if (!cart.ready) return null;
  if (lines.length === 0 && !placed) {
    return (
      <EmptyState icon={<ShoppingBag aria-hidden />} title={t("reserve.emptyTitle")} description={t("reserve.emptyText")}>
        <ButtonLink href="/products">{t("reserve.browse")}</ButtonLink>
      </EmptyState>
    );
  }
  const email = contact.email || session?.email || "";
  const stepIndex = stepIds.indexOf(step);
  const edit = (key: keyof Contact, value: string) => {
    setContact((c) => ({ ...c, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const editAddress = (patch: Partial<AddressDraft>) => {
    setAddress((a) => ({ ...a, ...patch }));
    setAddressErrors((e) => ({ ...e, ...Object.fromEntries(Object.keys(patch).map((k) => [k, undefined])) }));
  };
  const issues = Object.keys(check.issues).length > 0;

  const continueContact = (e: React.FormEvent) => {
    e.preventDefault();
    const next: ContactErrors = {};
    if (isBlank(contact.firstName)) next.firstName = t("validation.firstName");
    if (isBlank(contact.lastName)) next.lastName = t("validation.lastName");
    if (!isValidPhone(contact.phone)) next.phone = t("validation.phone");
    if (!isBlank(email) && !isValidEmail(email)) next.email = t("validation.email");
    setErrors(next);
    if (Object.keys(next).length) { window.setTimeout(() => focusFirstInvalid(formRef.current)); return; }
    setContact((c) => ({ ...c, email }));
    setSubmitError(undefined);
    setStep("fulfillment");
  };

  const continueFulfillment = () => {
    if (fulfillment === "delivery") {
      const next: AddressErrors = {};
      if (!address.department) next.department = t("validation.department");
      if (isBlank(address.commune)) next.commune = t("validation.commune");
      if (isBlank(address.street)) next.street = t("validation.street");
      setAddressErrors(next);
      if (Object.keys(next).length) { window.setTimeout(() => focusFirstInvalid(addressRef.current)); return; }
    }
    if (!fulfillmentReady) return;
    setSubmitError(undefined);
    setStep("payment");
  };

  const submit = async () => {
    if (policy.loading || policy.error != null) return; // whether terms apply is not known yet: the review step says so and offers a retry
    if (terms && !acknowledged) { setAckError(true); return; } // terms published: the server refuses an order that does not accept them
    if (!fulfillment || !quote || !method || !quote.total) return;
    if (issues) { setSubmitError(t("reserve.review.cartChanged")); return; }
    setAckError(false);
    setSubmitting(true);
    setSubmitError(undefined);
    setUncertain(false);
    // Identifiers, quantities, currency, the chosen ways and the fee that was shown: the server prices every line and the delivery itself.
    const body: ReservationRequest = {
      lines: requestLines,
      contact: { firstName: contact.firstName.trim(), lastName: contact.lastName.trim(), dialCode: contact.dialCode, phone: contact.phone.trim(), email: contact.email.trim() || undefined },
      locale,
      acknowledgedTerms: terms !== null && acknowledged,
      ...orderPaymentField(method),
      ...(fulfillment === "delivery" && quote.delivery?.fee
        ? { delivery: { department: address.department, commune: address.commune.trim(), locality: address.locality.trim() || undefined, street: address.street.trim(), directions: address.directions.trim() || undefined, expectedFee: minorToDecimal(quote.delivery.fee.amount, quote.delivery.fee.currency) } }
        : {}),
    };
    // One key per attempt, reused if the SAME request is sent again after an uncertain outcome (see lib/reservations/pending-submit.ts).
    const key = keyFor(JSON.stringify([body, !!session]), newIdempotencyKey);
    try {
      const dto = await submitReservation(body, key, { signedIn: !!session });
      clearPending();
      rememberAccess(dto.reference, body.contact.phone);
      rememberSubmitted(dto, dto.reference);
      setPlaced(true);
      if (direct) setBuyNow(null);
      else cart.clear();
      // The order exists. A card is paid on Stripe's page right away; if that page cannot be opened the confirmation says the order is unpaid and offers it again.
      if (method === "STRIPE_CHECKOUT" && (await startCardPayment(dto.reference, quote.total.currency, { kind: "guest", phone: body.contact.phone })).ok) return;
      router.push(`/reserve/confirmation/${encodeURIComponent(dto.reference)}`);
    } catch (e) {
      const unsure = isUncertainOutcome(e);
      if (!unsure) clearPending(); // a definite answer: the next attempt is a new request
      setUncertain(unsure);
      const code = problemOf(e)?.code ?? "";
      const fields = fieldProblems(e);
      const mapped: ContactErrors = {};
      if (fields["contact.firstName"]) mapped.firstName = t("validation.firstName");
      if (fields["contact.lastName"]) mapped.lastName = t("validation.lastName");
      if (fields["contact.phone"] || fields["contact.dialCode"]) mapped.phone = t("validation.phone");
      if (fields["contact.email"]) mapped.email = t("validation.email");
      if (fields.acknowledgedTerms) { setAckError(true); policy.reload(); } // the store published terms after this page loaded: ask for them now
      if (Object.keys(mapped).length) { setErrors(mapped); setStep("contact"); }
      else if (DELIVERY_CODES.has(code) || Object.keys(fields).some((f) => f.startsWith("delivery."))) { delivery.reload(); pickup.reload(); priced.reload(); setStep("fulfillment"); }
      else if (PAYMENT_CODES.has(code)) { priced.reload(); setStep("payment"); }
      setSubmitError(problemOf(e)?.status === 401 ? t("apiErrors.session_expired") : t(apiErrorKey(e)));
      if (code === "insufficient_stock" || code === "product_unavailable") check.reload();
      setSubmitting(false);
    }
  };

  const heading = "text-h2 outline-none";
  const view = pickup.view;
  const termsUnknown = policy.loading || policy.error != null; // never guess that terms exist, or that they do not
  const linkButton = "text-label min-h-11 px-2 font-semibold text-brand-700 underline underline-offset-2";
  const fee = fulfillment === "delivery" ? (quote?.delivery?.status === "AVAILABLE" ? quote.delivery.fee! : "pending") : null;
  const total = fulfillment ? (quote?.total ?? null) : null;
  const subtotal = quote?.subtotal ?? subtotals[0];
  const choosing = pickupUnknown || deliveryUnknown;
  const errorBox = submitError && <Alert tone="danger" live="assertive" title={t("reserve.review.errorTitle")}>{submitError}{uncertain && <span className="mt-1 block">{t("reserve.review.uncertain")}</span>}</Alert>;

  const summary = (
    <>
      <OrderLines lines={lines} />
      {!mixedCurrency && subtotal && <OrderSummary className="mt-5 border-t border-ink pt-4" subtotal={subtotal} fee={fee} total={total} />}
    </>
  );

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-16">
      <div className="min-w-0">
        <Stepper steps={stepIds.map((s) => t(`reserve.steps.${s}`))} current={stepIndex} onJump={(i) => setStep(stepIds[i])} />
        {direct && <p className="text-caption mt-3 text-ink-soft">{t("reserve.buyNowNote")} <Link href="/cart" className="font-semibold text-brand-700 underline underline-offset-2">{t("product.viewCart")}</Link></p>}

        {/* Compact summary on small screens */}
        <details className="group mt-4 rounded-card bg-sand-50 lg:hidden">
          <summary className="text-label flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 font-semibold">
            <span className="inline-flex items-center gap-2">{t("cart.summary")} <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" /></span>
            <MoneyTotals totals={total ? [total] : subtotals} />
          </summary>
          <div className="border-t border-line p-4">{summary}</div>
        </details>

        <div className="mt-6 max-w-2xl sm:mt-8">
          {mixedCurrency && <Alert tone="warning" className="mb-6" title={t("cart.mixedTitle")}>{t("cart.mixedText")} <Link href="/cart" className="font-semibold underline underline-offset-2">{t("reserve.review.backToCart")}</Link></Alert>}
          {issues && <Alert tone="warning" live="polite" className="mb-6" title={t("cart.issuesTitle")}>
            {t("reserve.review.cartChanged")}{" "}
            {direct
              ? <button type="button" className="font-semibold underline underline-offset-2" onClick={() => setBuyNow(check.refreshed[0])}>{t("cart.updatePrices")}</button>
              : <Link href="/cart" className="font-semibold underline underline-offset-2">{t("reserve.review.backToCart")}</Link>}
          </Alert>}

          {step === "contact" && (
            <form method="post" ref={formRef} onSubmit={continueContact} noValidate className="space-y-6">
              <h2 ref={headingRef} tabIndex={-1} className={heading}>{t("reserve.contact.title")}</h2>
              <OrderingClosedNotice />
              <p className="text-label font-normal text-ink-soft">
                {t("reserve.contact.intro")}{" "}
                {!session && <>{t("reserve.contact.haveAccount")} <Link href={loginPath("/reserve")} className="font-semibold text-brand-700 underline underline-offset-2">{t("reserve.contact.signIn")}</Link></>}
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField label={t("reserve.contact.firstName")} name="given-name" autoComplete="given-name" value={contact.firstName} onChange={(e) => edit("firstName", e.target.value)} error={errors.firstName} />
                <TextField label={t("reserve.contact.lastName")} name="family-name" autoComplete="family-name" value={contact.lastName} onChange={(e) => edit("lastName", e.target.value)} error={errors.lastName} />
                <div className="grid grid-cols-[7.5rem_1fr] gap-3 sm:col-span-2">
                  <SelectField label={t("reserve.contact.dialCode")} value={contact.dialCode} onChange={(e) => edit("dialCode", e.target.value)}>
                    {dialCodes.map((d) => <option key={d} value={d}>{d}</option>)}
                  </SelectField>
                  <TextField label={t("reserve.contact.phone")} type="tel" name="tel-national" autoComplete="tel-national" inputMode="tel" hint={t("reserve.contact.phoneHint")} value={contact.phone} onChange={(e) => edit("phone", e.target.value)} error={errors.phone} />
                </div>
                <TextField label={t("reserve.contact.email")} optional className="sm:col-span-2" type="email" name="email" autoComplete="email" inputMode="email" hint={t("reserve.contact.emailHint")} value={email} onChange={(e) => edit("email", e.target.value)} error={errors.email} />
              </div>
              <div className="flex flex-wrap gap-3">
                <Button type="submit" size="lg">{t("reserve.contact.continue")}</Button>
                <ButtonLink href="/cart" variant="ghost" size="lg">{t("reserve.contact.backToCart")}</ButtonLink>
              </div>
            </form>
          )}

          {step === "fulfillment" && (
            <div className="space-y-6">
              <h2 ref={headingRef} tabIndex={-1} className={heading}>{t("reserve.fulfillment.title")}</h2>
              {errorBox}
              {pickup.error != null && <ApiErrorState className="py-4" error={pickup.error} onRetry={pickup.reload} />}
              {delivery.error != null && <ApiErrorState className="py-4" error={delivery.error} onRetry={delivery.reload} />}
              {choosing && <div role="status" aria-label={t("common.loading")}><Skeleton className="h-24 w-full" /></div>}
              {!choosing && !pickupOpen && !deliveryOpen && pickup.error == null && delivery.error == null && <OrderingClosedNotice />}
              {!choosing && (pickupOpen || deliveryOpen) && (
                <fieldset className="grid gap-3 sm:grid-cols-2">
                  <legend className="sr-only">{t("reserve.fulfillment.title")}</legend>
                  {deliveryOpen && (
                    <ChoiceCard name="fulfillment" checked={fulfillment === "delivery"} onSelect={() => setFulfillmentChoice("delivery")} icon={<Truck className="size-5" />} title={t("reserve.fulfillment.delivery")}>
                      {t("reserve.fulfillment.deliveryDesc")}
                    </ChoiceCard>
                  )}
                  {pickupOpen && (
                    <ChoiceCard name="fulfillment" checked={fulfillment === "pickup"} onSelect={() => setFulfillmentChoice("pickup")} icon={<Store className="size-5" />} title={t("reserve.fulfillment.pickup")}>
                      {t("reserve.fulfillment.pickupDesc")}
                    </ChoiceCard>
                  )}
                </fieldset>
              )}
              {!choosing && !pickupOpen && deliveryOpen && view?.status === "disabled" && <Alert tone="info" title={t("reserve.fulfillment.pickupClosedTitle")}>{lt(view.message) || t("pickup.unavailableDefault")}</Alert>}

              {fulfillment === "delivery" && (
                <section ref={addressRef} aria-labelledby="address-title" className="space-y-4 border-t border-ink pt-5">
                  <div>
                    <h3 id="address-title" className="text-h3">{t("reserve.fulfillment.addressTitle")}</h3>
                    <p className="text-caption mt-1 text-ink-soft">{t("reserve.fulfillment.recipient", { name: `${contact.firstName} ${contact.lastName}`.trim(), phone: `${contact.dialCode} ${contact.phone}` })}</p>
                  </div>
                  <DeliveryForm address={address} errors={addressErrors} onChange={editAddress} zones={delivery.info?.zones ?? []} />
                  <DeliveryVerdict quote={quote} loading={priced.loading} error={priced.error} reload={priced.reload} ready={placeKnown} onUsePickup={pickupOpen ? () => setFulfillmentChoice("pickup") : undefined} />
                </section>
              )}

              {fulfillment === "pickup" && view?.status === "available" && (
                <section aria-labelledby="loc-title" className="space-y-3 border-t border-ink pt-5">
                  <h3 id="loc-title" className="text-h3">{t("reserve.fulfillment.pickupPlace")}</h3>
                  <div className="border-l-3 border-brand-700 bg-surface p-4 sm:p-5"><PickupInfo location={view.location} instructions={view.instructions} /></div>
                </section>
              )}

              <div className="flex flex-wrap gap-3">
                <Button size="lg" disabled={!fulfillment || mixedCurrency || (fulfillment === "delivery" && placeKnown && quote?.delivery?.status !== "AVAILABLE")} onClick={continueFulfillment}>{t("reserve.fulfillment.continue")}</Button>
                <Button variant="ghost" size="lg" onClick={() => setStep("contact")}>{t("common.back")}</Button>
              </div>
            </div>
          )}

          {step === "payment" && (
            <div className="space-y-6">
              <h2 ref={headingRef} tabIndex={-1} className={heading}>{t("reserve.pay.title")}</h2>
              {errorBox}
              {priced.error != null && <ApiErrorState className="py-4" error={priced.error} onRetry={priced.reload} />}
              {priced.loading && <div role="status" aria-label={t("common.loading")}><Skeleton className="h-24 w-full" /></div>}
              {quote && methods.length === 0 && <Alert tone="warning" live="polite">{t("reserve.pay.none")} <Link href="/info/contact" className="font-semibold underline underline-offset-2">{t("product.closedContact")}</Link></Alert>}
              {byPaymentTiming(methods).map((group) => (
                <fieldset key={group.timing} data-testid={`pay-${group.timing}`} className="grid gap-3">
                  <legend className="text-h3 mb-1">{t(`reserve.pay.${group.timing}Title`)}</legend>
                  <p className="text-label font-normal text-ink-soft">{t(`reserve.pay.${group.timing}Text`)}</p>
                  {group.methods.map((m) => (
                    <ChoiceCard key={m} name="payment-method" checked={method === m} onSelect={() => { setMethodChoice(m); setMethodError(false); }} icon={<MethodIcon method={m} />} title={t(methodLabelKey(m))}>
                      {t(`reserve.pay.desc.${m}`)}
                    </ChoiceCard>
                  ))}
                </fieldset>
              ))}
              {methodError && !method && <p role="alert" className="text-caption font-medium text-danger-fg">{t("reserve.pay.required")}</p>}
              <div className="flex flex-wrap gap-3">
                <Button size="lg" disabled={!quote || methods.length === 0} onClick={() => { if (!method) { setMethodError(true); return; } setSubmitError(undefined); setStep("review"); }}>{t("reserve.pay.continue")}</Button>
                <Button variant="ghost" size="lg" onClick={() => setStep("fulfillment")}>{t("common.back")}</Button>
              </div>
            </div>
          )}

          {step === "review" && (
            <div className="space-y-6">
              <h2 ref={headingRef} tabIndex={-1} className={heading}>{t("reserve.review.title")}</h2>
              <SectionCard title={t("reserve.review.contact")} action={<button type="button" onClick={() => setStep("contact")} className={linkButton}>{t("common.edit")}</button>}>
                <p className="text-label">{contact.firstName} {contact.lastName}</p>
                <p className="text-label font-normal text-ink-soft">{contact.dialCode} {contact.phone}{contact.email && <> · {contact.email}</>}</p>
              </SectionCard>
              <SectionCard title={t(fulfillment === "delivery" ? "reserve.review.delivery" : "reserve.review.pickup")} action={<button type="button" onClick={() => setStep("fulfillment")} className={linkButton}>{t("common.edit")}</button>}>
                {fulfillment === "delivery" && address.department && (
                  <>
                    <p className="text-label font-semibold">{address.street}</p>
                    <p className="text-label font-normal text-ink-soft">{[address.locality, address.commune, departmentNames[address.department]].filter(Boolean).join(", ")}</p>
                    {address.directions && <p className="text-caption mt-1 text-ink-soft">{address.directions}</p>}
                    {quote?.delivery?.zoneName && <p className="text-caption mt-2 text-ink-muted">{t("reserve.fulfillment.available", { zone: quote.delivery.zoneName })}</p>}
                  </>
                )}
                {fulfillment === "pickup" && view?.location?.addressLine && (
                  <>
                    <p className="text-label font-semibold">{view.location.storeName}</p>
                    <p className="text-label font-normal text-ink-soft">{view.location.addressLine}, {view.location.city}</p>
                  </>
                )}
              </SectionCard>
              <SectionCard title={t("reserve.review.payment")} action={<button type="button" onClick={() => setStep("payment")} className={linkButton}>{t("common.edit")}</button>}>
                {method && (
                  <>
                    <p className="text-label flex items-center gap-2 font-semibold"><MethodIcon method={method} className="size-4 text-brand-700" />{t(methodLabelKey(method))}</p>
                    <p className="text-label mt-1 font-normal text-ink-soft">{t(`reserve.pay.desc.${method}`)}</p>
                    {isPayLater(method) && <p className="text-label mt-1 font-semibold">{t("reserve.pay.laterReview")}</p>}
                  </>
                )}
              </SectionCard>
              <SectionCard title={t("reserve.review.items")}>{summary}</SectionCard>

              <section aria-labelledby="terms-title" className="border-l-3 border-brand-700 bg-brand-50 p-5">
                <h3 id="terms-title" className="text-h3">{t("reserve.review.termsTitle")}</h3>
                <ul className="text-label mt-3 list-disc space-y-1.5 pl-5 font-normal text-ink">
                  <li>{t("reserve.review.t1")}</li>
                  <li>{t("reserve.review.t2")}</li>
                  <li>{t(fulfillment === "delivery" ? "reserve.review.t3Delivery" : "reserve.review.t3Pickup")}</li>
                </ul>
                {policy.loading ? (
                  <div role="status" aria-label={t("common.loading")} className="mt-4"><Skeleton className="h-10 w-full" /></div>
                ) : policy.error != null ? (
                  <ApiErrorState className="mt-4 py-4" error={policy.error} onRetry={policy.reload} />
                ) : terms ? (
                  <>
                    <Checkbox className="mt-4" label={<>{t("reserve.review.accept")}{" "}<span className="font-normal text-ink-soft">({t("reserve.review.termsVersion", { version: terms.version })}{terms.url && <> · <Link href={terms.url} className="font-semibold text-brand-700 underline underline-offset-2">{t("reserve.review.readTerms")}</Link></>})</span></>} checked={acknowledged} onChange={(e) => { setAcknowledged(e.target.checked); setAckError(false); }} aria-invalid={ackError || undefined} />
                    {ackError && <p role="alert" className="text-caption mt-2 font-medium text-danger-fg">{t("reserve.review.acceptRequired")}</p>}
                  </>
                ) : null}
              </section>

              {check.error != null && <Alert tone="info" live="polite">{t("cart.checkFailed")}</Alert>}
              {priced.error != null && <ApiErrorState className="py-4" error={priced.error} onRetry={priced.reload} />}
              {errorBox}
              {!online && <Alert tone="warning" live="polite">{t("pwa.reserveOffline")}</Alert>}
              <div className="flex flex-wrap gap-3">
                <Button size="lg" loading={submitting} disabled={!online || !fulfillmentReady || !method || !total || termsUnknown || mixedCurrency || issues} onClick={submit}>
                  {submitting ? t("reserve.review.submitting") : uncertain ? t("reserve.review.retry") : method === "STRIPE_CHECKOUT" ? t("reserve.review.submitAndPay") : t("reserve.review.submit")}
                </Button>
                <Button variant="ghost" size="lg" disabled={submitting} onClick={() => setStep("payment")}>{t("common.back")}</Button>
              </div>
            </div>
          )}
        </div>
      </div>

      <aside aria-label={t("cart.summary")} className="ticket hidden h-fit lg:sticky lg:top-32 lg:block">
        <div className="p-6">
          <h2 className="text-h2 mb-5">{t("cart.summary")}</h2>
          {summary}
        </div>
      </aside>
    </div>
  );
}
