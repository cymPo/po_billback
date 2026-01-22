"use client";

import * as React from "react";
import { createClient } from "@/utils/supabase/client";

export type PoOrderItemsTotalResult = {
  total: number | null;
  itemCount: number;
  loading: boolean;
  error: string | null;
  refresh: () => void;
};

type OrderItemRow = {
  unique_id?: string | null;
  final_total?: number | string | null;
  quantity?: number | string | null;
  final_price?: number | string | null;
};

function num(v: unknown): number | null {
  if (typeof v === "number" && !Number.isNaN(v)) return v;
  if (typeof v === "string") {
    const n = Number(v);
    return Number.isNaN(n) ? null : n;
  }
  return null;
}

function lineTotal(row: OrderItemRow): number {
  const direct = num(row.final_total);
  if (direct !== null) return direct;

  const q = num(row.quantity) ?? 0;
  const p = num(row.final_price) ?? 0;
  return q * p;
}

function uniqueStrings(values: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const v of values) {
    const s = v.trim();
    if (!s) continue;
    if (seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

/**
 * Computes PO total from purchased_products.order_items (text[]) -> order_item.unique_id.
 * - If order_item.final_total exists, we use it.
 * - Otherwise fallback to quantity * final_price.
 */
export function usePoOrderItemsTotal(orderItemIds: string[] | null | undefined): PoOrderItemsTotalResult {
  const supabase = React.useMemo(() => createClient(), []);
  const [nonce, refresh] = React.useReducer((x: number) => x + 1, 0);

    const ids = React.useMemo(() => {
    const raw = orderItemIds ?? [];
    return uniqueStrings(Array.isArray(raw) ? raw : []);
  }, [orderItemIds]);

  const [total, setTotal] = React.useState<number | null>(null);
  const [itemCount, setItemCount] = React.useState<number>(0);
  const [loading, setLoading] = React.useState<boolean>(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;

    async function run() {
      if (ids.length === 0) {
        setTotal(null);
        setItemCount(0);
        setLoading(false);
        setError(null);
        return;
      }

      setLoading(true);
      setError(null);

            // NOTE: If your table name is not "order_item", change it here.
      const res = await supabase
        .from("order_item")
        .select("unique_id,final_total,quantity,final_price")
        .in("unique_id", ids);

      if (cancelled) return;

      if (res.error) {
        setTotal(null);
        setItemCount(0);
        setLoading(false);
        setError(res.error.message);
        return;
      }

      const rows = (res.data ?? []) as OrderItemRow[];
      const sum = rows.reduce((acc, r) => acc + lineTotal(r), 0);

      setTotal(sum);
      setItemCount(rows.length);
      setLoading(false);
      setError(null);
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [ids, supabase, nonce]);

  return { total, itemCount, loading, error, refresh };
}
