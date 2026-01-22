export type InvoiceStatus =
 | "needs_review"
  | "no_match"
  | "matched"
  | "processing"
  | "reviewed"
  | "failed";

export type UploadedInvoice = {
  id: string;
  uploadedAt: string;
  status: InvoiceStatus;

  // Drawer UI fields
  vendor?: string;
  invoiceNumber?: string;
  poNumber?: string;
  fileName?: string;

  // Used later (step #4)
  storagePath?: string;

  // Optional extras
  totalAmount?: number;
  matchScore?: number;
  matchedPurchasedProductId?: string;

  // Keep if you still use it somewhere
  label?: string;
};
