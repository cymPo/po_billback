export type InvoiceStatus =
 | "needs_review"
  | "no_match"
  | "matched"
  | "processing"
  | "reviewed"
  | "failed";

export type MatchStatus = "Processing" | "Matched" | "Needs Review" | "No Match" | "Failed";

export type UploadFile = {
  id: string;
  file: File;
  status: "uploading" | "done";
  progress: number; // 0..100 (best-effort UI)
};

export type ExtractResult = {
  id: string;
  uploadId: string;
  fileName: string;
  status: MatchStatus;
  vendor: string;
  invoiceNumber: string;
  poNumber: string;
  totalAmount: number | null;
  taxAmount: number | null;
  itemsCount: number;
  confidence: number | null; // 0..100
  notes: string | null;
  storagePath: string | null;
};

export type UploadedInvoice = {
  id: string;
  uploadedAt: string;
  status: InvoiceStatus;

  // Drawer UI fields
  vendor?: string;
  invoiceNumber?: string;
  poNumber?: string;
  invoiceDate?: string;
  dueDate?: string;
  postingDate?: string;
  fileName?: string;

  // Used later (step #4)
  storagePath?: string;

  // Optional extras
  totalAmount?: number;
  taxAmount?: number;
  matchScore?: number;
  matchedPurchasedProductId?: string;

  // Keep if you still use it somewhere
  label?: string;
};
