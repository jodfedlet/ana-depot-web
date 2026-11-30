/**
 * The same rule as the API's `HaitianPhone`: country code 509 and an eight-digit subscriber number starting with 2-9,
 * stored as `+509XXXXXXXX`. Spaces, hyphens, dots and parentheses are ignored. Other country codes are refused.
 */
const COUNTRY = "509";

export function tryNormalizeHaitianPhone(input: string | null | undefined): string | null {
  if (input == null) return null;
  const s = input.trim();
  if (!s || !/^[0-9 ()\-.+]+$/.test(s)) return null;
  const plus = s.startsWith("+");
  if (s.indexOf("+", 1) >= 0 || (plus && s.length === 1)) return null;
  const digits = s.replace(/[^0-9]/g, "");
  let subscriber: string;
  if (plus || digits.startsWith("00")) {
    const international = plus ? digits : digits.slice(2);
    if (!international.startsWith(COUNTRY) || international.length !== COUNTRY.length + 8) return null;
    subscriber = international.slice(COUNTRY.length);
  } else if (digits.length === 8) {
    subscriber = digits;
  } else if (digits.length === COUNTRY.length + 8 && digits.startsWith(COUNTRY)) {
    subscriber = digits.slice(COUNTRY.length);
  } else {
    return null;
  }
  if (!/^[2-9][0-9]{7}$/.test(subscriber)) return null;
  return `+${COUNTRY}${subscriber}`;
}

/** `+50937123456` shown as `+509 3712 3456`. Anything else is returned unchanged. */
export function formatHaitianPhone(canonical: string): string {
  const m = /^\+509(\d{4})(\d{4})$/.exec(canonical);
  return m ? `+509 ${m[1]} ${m[2]}` : canonical;
}
