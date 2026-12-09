import type { Locale } from "@/i18n/config";

/** Text authored in the two content languages (admin-authored content and sample data). */
export interface LText {
  fr: string;
  ht: string;
}
export const L = (fr: string, ht: string): LText => ({ fr, ht });
export const emptyLText = (): LText => ({ fr: "", ht: "" });
/** The text in the reader's language when the store wrote it in that language, else French, else Creole (there is no English store content). */
export const pick = (text: LText, locale: Locale): string => (locale === "ht" && text.ht) || text.fr || text.ht;
export const isEmptyLText = (t: LText) => !t.fr.trim() && !t.ht.trim();
