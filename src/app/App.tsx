import { QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import { RouterProvider, createBrowserRouter } from "react-router";
import { clearOnIdentityChange, queryClient } from "@/core/query/query-client";
import { syncAccountLocale } from "@/i18n/account-locale";
import { localeStore } from "@/i18n/locale-store";
import { authStore } from "@/lib/auth/auth-store";
import { appContext } from "@/lib/auth/use-app-context";
import { routes } from "./router/routes";

const router = createBrowserRouter(routes);

export function App() {
  useEffect(() => clearOnIdentityChange(queryClient, authStore), []);
  useEffect(() => syncAccountLocale(appContext, localeStore), []);
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
