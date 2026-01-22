"use client";

import * as React from "react";
import { createClient } from "@/utils/supabase/client";

export type OrderItemsResult = {
  items: Record<string, unknown>[];
  loading: boolean;
  error: string | null;
  refresh: () => void;
};

function uniqueStrings(values: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const v of values) {
    const s = v.trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

export function useOrderItems(orderItemIds: string[] | null | undefined): OrderItemsResult {
  const supabase = React.useMemo(() => createClient(), []);
  const [nonce, refresh] = React.useReducer((x: number) => x + 1, 0);

  const ids = React.useMemo(() => uniqueStrings(orderItemIds ?? []), [orderItemIds]);

  const [items, setItems] = React.useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;

    async function run() {
      if (ids.length === 0) {
        setItems([]);
        setLoading(false);
        setError(null);
        return;
      }

      setLoading(true);
      setError(null);

      const res = await supabase
        .from("order_item")
        .select("*")
        .in("unique_id", ids);

      if (cancelled) return;

      if (res.error) {
        setItems([]);
        setLoading(false);
        setError(res.error.message);
        return;
      }

      // preserve ordering of ids
      const byId = new Map<string, Record<string, unknown>>();
      for (const row of (res.data ?? []) as Record<string, unknown>[]) {
        const id = typeof row.unique_id === "string" ? row.unique_id : "";
        if (id) byId.set(id, row);
      }

      setItems(ids.map((id) => byId.get(id)).filter(Boolean) as Record<string, unknown>[]);
      setLoading(false);
      setError(null);
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [ids, supabase, nonce]);

  return { items, loading, error, refresh };
}
