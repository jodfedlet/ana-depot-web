/**
 * Correlation IDs use the alphabet and length accepted by the API (`[A-Za-z0-9_-]{8,64}`): anything else is replaced, never echoed.
 * The proxy's page-navigation ID is diagnostic for that page response; each browser API operation separately generates an ID sent to Spring Boot.
 */
export const CORRELATION_HEADER = "x-correlation-id";
const VALID = /^[A-Za-z0-9_-]{8,64}$/;

export const isValidCorrelationId = (value: string | null | undefined): value is string => typeof value === "string" && VALID.test(value);

/** The inbound id when it is well formed, otherwise a fresh one. */
export const correlationIdFrom = (inbound: string | null | undefined): string => (isValidCorrelationId(inbound) ? inbound : crypto.randomUUID());
