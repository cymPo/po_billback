"use client";

import * as React from "react";
import { createClient } from "@/utils/supabase/client";

export type PurchasedProduct = {
  id: string;
  po_number: string | null;
  order_items: string[] | null; // text[]
  raw: Record<string, unknown>;
};

export type PurchasedProductResult = {
  data: PurchasedProduct | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
};

export function usePurchasedProduct(id: string | null): PurchasedProductResult {
  const supabase = React.useMemo(() => createClient(), []);
  const [nonce, refresh] = React.useReducer((x: number) => x + 1, 0);

  const [data, setData] = React.useState<PurchasedProduct | null>(null);
  const [loading, setLoading] = React.useState<boolean>(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;

    async function run() {
      const poId = (id ?? "").trim();
      if (!poId) {
        setData(null);
        setLoading(false);
        setError(null);
        return;
      }

      setLoading(true);
      setError(null);

      const res = await supabase
        .from("purchased_products")
        .select("id,po_number,order_items,raw")
        .eq("id", poId)
        .maybeSingle();

      if (cancelled) return;

      if (res.error) {
        setData(null);
        setLoading(false);
        setError(res.error.message);
        return;
      }

      setData((res.data ?? null) as PurchasedProduct | null);
      setLoading(false);
      setError(null);
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [id, supabase, nonce]);

  return { data, loading, error, refresh };
}
