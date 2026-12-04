import type { Metadata } from "next";
import "../globals.css";

export const metadata: Metadata = {
  title: "Ana Dépôt",
  robots: { index: false, follow: false },
};

export default function RedirectLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
