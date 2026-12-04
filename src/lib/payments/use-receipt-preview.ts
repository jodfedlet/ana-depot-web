"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { BinaryBody } from "../api/storage-transfer";
import { IDLE_PREVIEW, createReceiptPreview } from "./receipt-preview";

/** One receipt preview for the life of a component. Give the component a `key` of the receipt id, so another receipt starts empty and the old URL is revoked. */
export function useReceiptPreview() {
  const [state, setState] = useState(IDLE_PREVIEW);
  const controller = useRef<ReturnType<typeof createReceiptPreview> | null>(null);
  useEffect(() => {
    const mine = createReceiptPreview(setState);
    controller.current = mine;
    return () => mine.close();
  }, []);
  const open = useCallback((download: (signal: AbortSignal) => Promise<BinaryBody>) => void controller.current?.open(download), []);
  return { ...state, open };
}
