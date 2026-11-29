"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { useT } from "@/i18n/provider";
import { Input } from "./ui/input";

/**
 * The block's password `Input` with a show/hide control (a GAP of the official block, documented in docs/authentication.md). It is presentation only: the value,
 * the name, the id and the `autocomplete` hint are the caller's, nothing is validated or stored here, and the field is a password field again on every mount.
 * The toggle is a real button (keyboard and screen-reader operable) that never submits the form; `aria-pressed` tells whether the password is visible.
 */
export function PasswordInput({ id, className, ...props }: Omit<ComponentProps<typeof Input>, "type"> & { id: string }) {
  const t = useT();
  const [visible, setVisible] = useState(false);
  const label = visible ? t("auth.hidePassword") : t("auth.showPassword");
  return (
    <div className="relative">
      <Input id={id} type={visible ? "text" : "password"} className={`pr-12 ${className ?? ""}`} {...props} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={label}
        aria-pressed={visible}
        aria-controls={id}
        title={label}
        className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-control text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2"
      >
        {visible ? <EyeOff aria-hidden className="size-5" /> : <Eye aria-hidden className="size-5" />}
      </button>
    </div>
  );
}
