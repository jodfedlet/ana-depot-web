/**
 * One correlation id follows a user action through every hop: browser -> `X-Correlation-Id` -> Spring Boot API (same header, echoed in its response, its log line and its problem body).
 * For a PAGE request the id is minted by the Next.js proxy (a browser cannot set headers on a navigation) and handed to Server Components, so the server-side calls they make
 * (the admin gate asking `GET /api/v1/me`) carry it too. Same alphabet and length as the API accepts (`[A-Za-z0-9_-]{8,64}`): anything else is replaced, never echoed.
 */
export const CORRELATION_HEADER = "x-correlation-id";
const VALID = /^[A-Za-z0-9_-]{8,64}$/;

export const isValidCorrelationId = (value: string | null | undefined): value is string => typeof value === "string" && VALID.test(value);

/** The inbound id when it is well formed, otherwise a fresh one. */
export const correlationIdFrom = (inbound: string | null | undefined): string => (isValidCorrelationId(inbound) ? inbound : crypto.randomUUID());
