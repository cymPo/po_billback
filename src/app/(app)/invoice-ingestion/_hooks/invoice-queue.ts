"use client";

import * as React from "react";
import { createClient } from "@/utils/supabase/client";
import type { UploadedInvoice, InvoiceStatus } from "../_components/types";

const TABLE_NAME = "ingested_invoices";

type IngestedInvoiceRow = {
  id: string; // uuid
  file_name: string;
  storage_path: string;
  vendor: string | null;
  invoice_number: string | null;
  po_number: string | null;
  invoice_date: string | null; // stored as text in your table
  due_date: string | null;
  posting_date: string | null;
  total_amount: number | null; // numeric -> number
  tax: number | null;
  status: string; // NOT NULL in your table
  match_score: number | null;
  matched_purchased_product_id: string | null;
  created_at: string; // timestamptz -> ISO string
};

function normalizeStatus(input: string): string {
  return input.trim().toLowerCase().replace(/\s+/g, "_");
}

function toStatus(dbStatus: string): InvoiceStatus {
  const s = normalizeStatus(dbStatus);

  if (s === "needs_review" || s === "needsreview") return "needs_review";
  if (s === "no_match" || s === "nomatch") return "no_match";
  if (s === "matched") return "matched";
  if (s === "processing") return "processing";
  if (s === "reviewed") return "reviewed";
  if (s === "failed") return "failed";

  // Default fallback
  return "needs_review";
}

function formatUploadedAt(iso: string) {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;

  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  const hh = String(dt.getHours()).padStart(2, "0");
  const mi = String(dt.getMinutes()).padStart(2, "0");

  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

export function useInvoiceQueue() {
  const supabase = React.useMemo(() => createClient(), []);
  const [invoices, setInvoices] = React.useState<UploadedInvoice[]>([]);
  const [loading, setLoading] = React.useState<boolean>(true);
  const [error, setError] = React.useState<string | null>(null);

  const refresh = React.useCallback(async () => {
    setLoading(true);
    setError(null);

    const { data, error } = await supabase
      .from(TABLE_NAME)
      .select(
        "id,file_name,storage_path,vendor,invoice_number,po_number,invoice_date,due_date,posting_date,total_amount,tax,status,match_score,matched_purchased_product_id,created_at"
      )
      .order("created_at", { ascending: false });

    if (error) {
      setError(error.message);
      setInvoices([]);
      setLoading(false);
      return;
    }

    const rows = (data ?? []) as IngestedInvoiceRow[];

    const mapped: UploadedInvoice[] = rows.map((r) => ({
  id: r.id,
  status: toStatus(r.status),
  uploadedAt: formatUploadedAt(r.created_at),

  vendor: r.vendor ?? undefined,
  invoiceNumber: r.invoice_number ?? undefined,
  poNumber: r.po_number ?? undefined,
  invoiceDate: r.invoice_date ?? undefined,
  dueDate: r.due_date ?? undefined,
  postingDate: r.posting_date ?? undefined,
  fileName: r.file_name ?? undefined,
  storagePath: r.storage_path ?? undefined,

  totalAmount: r.total_amount ?? undefined,
  taxAmount: r.tax ?? undefined,
  matchScore: r.match_score ?? undefined,
  matchedPurchasedProductId: r.matched_purchased_product_id ?? undefined,

  // Optional legacy label
  label: r.vendor ?? r.file_name,
}));


    setInvoices(mapped);
    setLoading(false);
  }, [supabase]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  return { invoices, loading, error, refresh };
}
