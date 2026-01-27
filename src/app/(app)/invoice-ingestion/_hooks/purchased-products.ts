"use client";

import * as React from "react";
import { createClient } from "@/utils/supabase/client";

export type PurchasedProductOption = {
  id: string;
  poNumber: string;
  vendorName: string;
  createdDate: string | null;
  uploadedDate: string | null;
};

export type PurchasedProductsResult = {
  items: PurchasedProductOption[];
  loading: boolean;
  error: string | null;
  refresh: () => void;
};

function getVendorName(row: Record<string, unknown> | null | undefined): string {
  if (!row) return "";
  const v = row["vendor_name"];
  return typeof v === "string" ? v.trim() : "";
}

export function usePurchasedProductsList(
  limit = 800,
  enabled = true
): PurchasedProductsResult {
  const supabase = React.useMemo(() => createClient(), []);
  const [nonce, refresh] = React.useReducer((x: number) => x + 1, 0);

  const [items, setItems] = React.useState<PurchasedProductOption[]>([]);
  const [loading, setLoading] = React.useState<boolean>(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;

    async function run() {
      if (!enabled) {
        setItems([]);
        setLoading(false);
        setError(null);
        return;
      }

      setLoading(true);
      setError(null);

      const res = await supabase
        .from("purchased_products")
        .select(
          "id,po_number,created_date,uploaded_date,purchased_vendor_id,bubble_vendors_info(vendor_name)"
        )
        .order("created_date", { ascending: false })
        .limit(limit);

      if (cancelled) return;

      if (res.error) {
        setItems([]);
        setLoading(false);
        setError(res.error.message);
        return;
      }

      const rows = (res.data ?? []) as Array<Record<string, unknown>>;

      const mapped = rows.map((row) => {
        const vendorInfoRaw = row["bubble_vendors_info"];
        const vendorInfo = Array.isArray(vendorInfoRaw)
          ? (vendorInfoRaw[0] as Record<string, unknown> | undefined)
          : (vendorInfoRaw as Record<string, unknown> | undefined);

        return {
          id: String(row["id"] ?? "").trim(),
          poNumber: String(row["po_number"] ?? "").trim(),
          vendorName: getVendorName(vendorInfo),
          createdDate:
            typeof row["created_date"] === "string" ? row["created_date"] : null,
          uploadedDate:
            typeof row["uploaded_date"] === "string" ? row["uploaded_date"] : null,
        } as PurchasedProductOption;
      });

      setItems(mapped.filter((row) => row.id));
      setLoading(false);
      setError(null);
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [enabled, limit, supabase, nonce]);

  return { items, loading, error, refresh };
}
