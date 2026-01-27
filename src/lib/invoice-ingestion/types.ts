// src/lib/invoice-ingestion/types.ts
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";

export type SB = SupabaseClient<Database>;

export type GeminiLineItem = {
  name?: string | null;
  description?: string | null;
  quantity?: number | null;
  unit_price?: number | null;
  amount?: number | null;
  sku?: string | null;
  gl_code?: string | null;
};

export type GeminiExtraction = {
  vendor_name?: string | null;
  invoice_number?: string | null;
  po_number?: string | null;
  invoice_date?: string | null;
  due_date?: string | null;
  posting_date?: string | null;
  total?: number | null;
  tax?: number | null;
  currency?: string | null;
  line_items?: GeminiLineItem[];
  notes?: string | null;
};

export type UiLineItem = {
  name: string | null;
  description: string;
  qty: number | null;
  unitPrice: number | null;
  lineTotal: number | null;
  glCode: string | null;
  invoiceLineIndex: number | null;
  extractedRaw: Record<string, unknown> | null;
};

export type MatchStatus = "Matched" | "Needs Review" | "No Match";

export type PoLineItem = {
  uniqueId: string;
  productName: string;
  qty: number;
  unitPrice: number | null;
  lineTotal: number | null;
};

export type MatchResult = {
  status: MatchStatus;
  score: number;
  bestMatch: {
    purchasedProductId: string;
    poNumber: string;
    vendorId: string;
    poTotal: number | null;
    orderItemIds: string[];
    poItems: PoLineItem[];
  } | null;
  reasons: string[];
  lineItemSummary: {
    invoiceLineCount: number;
    poLineCount: number;
    matchedLineCount: number;
  };
};

export type UiResult = {
  id: string;
  fileName: string;
  storagePath: string;
  invoiceId?: string;

  status: MatchStatus | "Failed";
  vendor: string;
  invoiceNumber: string;
  poNumber: string;
  invoiceDate: string;
  dueDate: string;
  postingDate: string;
  invoiceDateRaw: string | null;
  dueDateRaw: string | null;
  postingDateRaw: string | null;
  totalAmount: number | null;
  taxAmount: number | null;
  notes: string | null;
  items: UiLineItem[];

  match: MatchResult;
};
