import { Outlet } from "react-router";
import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import { PaymentCapabilitiesProvider } from "@/lib/api/payment-capabilities";

/** Customer site chrome: header, main landmark, footer. */
export function StoreLayout() {
  return (
    <PaymentCapabilitiesProvider>
      <Header />
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </PaymentCapabilitiesProvider>
  );
}
