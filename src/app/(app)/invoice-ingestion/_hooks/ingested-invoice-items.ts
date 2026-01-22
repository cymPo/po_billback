"use client";

import * as React from "react";
import { createClient } from "@/utils/supabase/client";

export type IngestedInvoiceItemsResult = {
  items: Record<string, unknown>[];
  loading: boolean;
  error: string | null;
  refresh: () => void;
};

function asId(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

export function useIngestedInvoiceItems(
  ingestedInvoiceId: string | null | undefined
): IngestedInvoiceItemsResult {
  const supabase = React.useMemo(() => createClient(), []);
  const [nonce, refresh] = React.useReducer((x: number) => x + 1, 0);

  const [items, setItems] = React.useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;

    async function run() {
      const id = asId(ingestedInvoiceId);
      if (!id) {
        setItems([]);
        setLoading(false);
        setError(null);
        return;
      }

      setLoading(true);
      setError(null);

      const res = await supabase
        .from("ingested_invoice_items")
        .select("*")
        // change these column names if yours is different
        .or(`ingested_invoice_id.eq.${id},invoice_id.eq.${id}`)
        .order("created_at", { ascending: true });

      if (cancelled) return;

      if (res.error) {
        setItems([]);
        setLoading(false);
        setError(res.error.message);
        return;
      }

      setItems((res.data ?? []) as Record<string, unknown>[]);
      setLoading(false);
      setError(null);
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [ingestedInvoiceId, supabase, nonce]);

  return { items, loading, error, refresh };
}
