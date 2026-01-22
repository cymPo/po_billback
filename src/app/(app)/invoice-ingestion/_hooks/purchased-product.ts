"use client";

import * as React from "react";
import { createClient } from "@/utils/supabase/client";

export type PurchasedProductResult = {
  data: Record<string, unknown> | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
};

export function usePurchasedProduct(purchasedProductId: string | null | undefined): PurchasedProductResult {
  const supabase = React.useMemo(() => createClient(), []);
  const [nonce, refresh] = React.useReducer((x: number) => x + 1, 0);

  const [data, setData] = React.useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = React.useState<boolean>(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;

    async function run() {
      const id = (purchasedProductId ?? "").trim();

      if (!id) {
        setData(null);
        setLoading(false);
        setError(null);
        return;
      }

      setLoading(true);
      setError(null);

      const res = await supabase.from("purchased_products").select("*").eq("id", id).maybeSingle();

      if (cancelled) return;

      if (res.error) {
        setData(null);
        setLoading(false);
        setError(res.error.message);
        return;
      }

      setData((res.data ?? null) as Record<string, unknown> | null);
      setLoading(false);
      setError(null);
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [purchasedProductId, supabase, nonce]);

  return { data, loading, error, refresh };
}
