import type { MatchResult, PoLineItem, SB, UiLineItem } from "./types";

function normalizeText(s: string) {
  return s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ");
}

function tokenSimilarity(a: string, b: string) {
  const aa = normalizeText(a);
  const bb = normalizeText(b);
  const A = new Set(aa.split(" ").filter(Boolean));
  const B = new Set(bb.split(" ").filter(Boolean));
  if (A.size === 0 || B.size === 0) return 0;

  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;

  const union = A.size + B.size - inter;
  return union === 0 ? 0 : inter / union;
}

function matchInvoiceItemsToPo(
  invoiceItems: UiLineItem[],
  poItems: PoLineItem[]
): Map<number, PoLineItem> {
  const usedPo = new Set<number>();
  const matches = new Map<number, PoLineItem>();

  for (let i = 0; i < invoiceItems.length; i++) {
    const inv = invoiceItems[i];
    const invText = (inv.description || inv.name || "").trim();
    if (!invText) continue;

    let bestIdx = -1;
    let bestSim = 0;

    for (let j = 0; j < poItems.length; j++) {
      if (usedPo.has(j)) continue;
      const sim = tokenSimilarity(invText, poItems[j].productName);
      if (sim > bestSim) {
        bestSim = sim;
        bestIdx = j;
      }
    }

    if (bestIdx >= 0 && bestSim >= 0.42) {
      usedPo.add(bestIdx);
      matches.set(i, poItems[bestIdx]);
    }
  }

  return matches;
}

export async function saveIngestedInvoice(params: {
  supabase: SB;
  fileName: string;
  storagePath: string;

  vendor: string;
  invoiceNumber: string;
  poNumber: string;
  invoiceDate: string;
  dueDate: string;
  postingDate: string;
  invoiceDateRaw?: string | null;
  dueDateRaw?: string | null;
  postingDateRaw?: string | null;
  totalAmount: number | null;
  taxAmount: number | null;

  items: UiLineItem[];
  match: MatchResult;
}) {
  const {
    supabase,
    fileName,
    storagePath,
    vendor,
    invoiceNumber,
    poNumber,
    invoiceDate,
    dueDate,
    postingDate,
    invoiceDateRaw,
    dueDateRaw,
    postingDateRaw,
    totalAmount,
    taxAmount,
    items,
    match,
  } = params;

  const invoiceDateValue = invoiceDate.trim() ? invoiceDate.trim() : null;
  const dueDateValue = dueDate.trim() ? dueDate.trim() : null;
  const postingDateValue = postingDate.trim() ? postingDate.trim() : null;

  // 1) Save invoice header
  const insertInvoice = await supabase
    .from("ingested_invoices")
    .insert({
      file_name: fileName,
      storage_path: storagePath,

      vendor,
      invoice_number: invoiceNumber,
      po_number: poNumber,
      invoice_date: invoiceDateValue,
      due_date: dueDateValue,
      posting_date: postingDateValue,
      invoice_date_raw: invoiceDateRaw ?? null,
      due_date_raw: dueDateRaw ?? null,
      posting_date_raw: postingDateRaw ?? null,
      total_amount: totalAmount,
      tax: taxAmount,

      status: match.status,
      match_score: match.score,
      matched_purchased_product_id: match.bestMatch?.purchasedProductId ?? null,
    })
    .select("id")
    .single();

  if (insertInvoice.error || !insertInvoice.data) {
    throw new Error(
      `Failed to insert ingested_invoices: ${insertInvoice.error?.message ?? "Unknown"}`
    );
  }

  const invoiceId = insertInvoice.data.id as string;

  // 2) Save invoice items
  if (items.length > 0) {
    const poMatches = match.bestMatch
      ? matchInvoiceItemsToPo(items, match.bestMatch.poItems)
      : new Map<number, PoLineItem>();

    const payload = items.map((it, idx) => {
      const matchPo = poMatches.get(idx);
      return {
      invoice_id: invoiceId,
      name: it.name ?? null,
      description: it.description,
      qty: it.qty,
      unit_price: it.unitPrice,
      line_total: it.lineTotal,
      gl_code: it.glCode ?? null,
      include: true,
      matched_order_item_id: matchPo?.uniqueId ?? null,
      po_unit_price: matchPo?.unitPrice ?? null,
      po_line_total: matchPo?.lineTotal ?? null,
      invoice_line_index:
        it.invoiceLineIndex != null ? it.invoiceLineIndex : idx,
      extracted_raw: it.extractedRaw ?? null,
    };
    });

    const insertItems = await supabase
      .from("ingested_invoice_items")
      .insert(payload);

    if (insertItems.error) {
      throw new Error(
        `Failed to insert ingested_invoice_items: ${insertItems.error.message}`
      );
    }
  }

  return { invoiceId };
}
