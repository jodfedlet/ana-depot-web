import { notFound } from "next/navigation";
import { locales } from "@/i18n/config";

/**
 * Static localized not-found route. Product and category shells resolve unknown records through the API after hydration.
 */
export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export default async function MissingPage() {
  notFound();
}
