"use client";

import { Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** The person's OWN account id (shown to them on the "access denied" screen), with a copy button. Labels arrive translated from the server. */
export function CopyAccountId({ id, label, copyLabel, copiedLabel }: { id: string; label: string; copyLabel: string; copiedLabel: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-2">
      <p className="text-label font-semibold" id="account-id-label">{label}</p>
      <div className="flex flex-wrap items-center gap-2">
        <code aria-labelledby="account-id-label" translate="no" data-testid="account-id" className="text-caption select-all break-all rounded-control bg-sand-100 px-2.5 py-2 font-mono">{id}</code>
        <Button type="button" variant="outline" size="sm" onClick={() => { void navigator.clipboard?.writeText(id).then(() => setCopied(true), () => undefined); }}>
          <Copy aria-hidden className="size-4" />{copyLabel}
        </Button>
      </div>
      <p role="status" className="text-caption min-h-5 text-ink-soft">{copied ? copiedLabel : ""}</p>
    </div>
  );
}
