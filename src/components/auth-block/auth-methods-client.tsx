"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { useT } from "@/i18n/provider";
import { type AuthMethods, getAuthMethods } from "@/lib/auth/auth-methods";
import { LoginForm, LoginStatusNotice } from "./login-form";
import { SignUpClosed } from "./sign-up-closed";
import { SignUpForm } from "./sign-up-form";

export function AuthMethodsLoading() {
  const t = useT();
  return <p role="status" className="text-label py-8 text-center text-ink-soft">{t("common.loading")}</p>;
}

type Props = { mode: "login"; unavailable: ReactNode } | { mode: "sign-up" };

/**
 * The sign-in or sign-up card, shaped by what the Supabase project offers right now (`lib/auth/auth-methods.ts`): ONE card with the e-mail form, a divider and one
 * button per OAuth provider; nothing to offer at all shows the localized "unavailable" state; closed registration shows a notice instead of a form.
 */
export function AuthMethodsClient(props: Props) {
  const searchParams = useSearchParams();
  const [methods, setMethods] = useState<AuthMethods | null>(null);

  useEffect(() => {
    let active = true;
    void getAuthMethods().then((answer) => { if (active) setMethods(answer); });
    return () => { active = false; };
  }, []);

  const param = props.mode === "login" ? searchParams.get("status") : null;
  const status = param === "expired" || param === "signed_out" ? param : undefined;
  // "you are signed out" / "your session expired" is known from the URL: it must not wait for the project's settings
  if (!methods) return <>{status && <LoginStatusNotice status={status} />}<AuthMethodsLoading /></>;
  if (props.mode === "login") {
    if (!methods.emailPassword && methods.providers.length === 0) return props.unavailable;
    return <LoginForm status={status} providers={methods.providers} showEmail={methods.emailPassword} />;
  }
  if (methods.signUp) return <SignUpForm providers={methods.providers} />;
  if (methods.signUpOpen && methods.providers.length > 0) return <SignUpForm providers={methods.providers} showEmail={false} />;
  return <SignUpClosed />;
}
