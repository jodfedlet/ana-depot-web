import { QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import { RouterProvider, createBrowserRouter } from "react-router";
import { clearOnIdentityChange, queryClient } from "@/core/query/query-client";
import { authStore } from "@/lib/auth/auth-store";
import { routes } from "./router/routes";

const router = createBrowserRouter(routes);

export function App() {
  useEffect(() => clearOnIdentityChange(queryClient, authStore), []);
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
