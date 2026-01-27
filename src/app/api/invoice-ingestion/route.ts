import { NextResponse } from "next/server";
import type { UiResult } from "@/lib/invoice-ingestion/types";

import { makeServiceSupabaseClient } from "@/lib/invoice-ingestion/supabase";
import { uploadInvoiceToStorage } from "@/lib/invoice-ingestion/storage";
import {
  extractInvoiceWithGemini,
  mapExtractionToUi,
  assignGlCodesWithGemini,
} from "@/lib/invoice-ingestion/extract";
import { matchInvoiceToPurchasedProducts } from "@/lib/invoice-ingestion/match";
import { saveIngestedInvoice } from "@/lib/invoice-ingestion/persist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type GlAccount = { code: string; name: string };

function isFile(v: unknown): v is File {
  return typeof v === "object" && v !== null && "arrayBuffer" in v;
}

async function loadGlAccounts(supabase: ReturnType<typeof makeServiceSupabaseClient>) {
  const res = await supabase
    .from("v2_gl_accounts")
    .select("gl_account_code, gl_account_name")
    .limit(2000);

  if (res.error || !res.data) return [];

  return (res.data as Array<{ gl_account_code: string | null; gl_account_name: string | null }>)
    .map((row) => ({
      code: String(row.gl_account_code ?? "").trim(),
      name: String(row.gl_account_name ?? "").trim(),
    }))
    .filter((row) => row.code.length > 0 && row.name.length > 0) as GlAccount[];
}

function isGlGeminiEnabled() {
  return String(process.env.ENABLE_GEMINI_GL_MATCHING ?? "").trim() === "true";
}

export async function POST(req: Request) {
  try {
    const supabase = makeServiceSupabaseClient();
    const glAccounts = await loadGlAccounts(supabase);
    const allowedGlCodes = new Set(glAccounts.map((g) => g.code));

    const form = await req.formData();
    const files = form.getAll("files").filter(isFile);

    if (files.length === 0) {
      return NextResponse.json(
        { error: "No files received. Send FormData with key `files`." },
        { status: 400 }
      );
    }

    const results: UiResult[] = [];

    for (const f of files) {
      const fileName = f.name;

      // 1) read bytes
      const ab = await f.arrayBuffer();
      const buffer = Buffer.from(ab);

      // 2) upload storage (real upload)
      const { storagePath } = await uploadInvoiceToStorage({
        supabase,
        fileName,
        bytes: new Uint8Array(ab),
        contentType: f.type,
      });

      // 3) extract invoice fields + items via Gemini
      const { extraction } = await extractInvoiceWithGemini({
        fileName,
        buffer,
      });

      let ui = mapExtractionToUi(extraction, allowedGlCodes);

      if (isGlGeminiEnabled() && glAccounts.length > 0 && ui.items.length > 0) {
        const assignments = await assignGlCodesWithGemini({
          lineItems: ui.items,
          glAccounts,
        });
        const byIndex = new Map<number, string | null>(
          assignments.map((a) => [a.index, a.gl_code])
        );

        ui = {
          ...ui,
          items: ui.items.map((it, idx) => {
            const assigned = byIndex.get(idx) ?? null;
            const assignedOk = assigned && allowedGlCodes.has(assigned) ? assigned : null;
            const existingOk =
              it.glCode && allowedGlCodes.has(it.glCode) ? it.glCode : null;
            return { ...it, glCode: assignedOk ?? existingOk ?? null };
          }),
        };
      }

      // 4) match invoice against purchased_products + order_item
      const match = await matchInvoiceToPurchasedProducts({
        supabase,
        poNumber: ui.poNumber,
        vendorText: ui.vendor,
        invoiceTotal: ui.totalAmount,
        invoiceItems: ui.items,
      });

      // ✅ 5) persist to DB tables (ingested_invoices + ingested_invoice_items)
      const { invoiceId } = await saveIngestedInvoice({
        supabase,
        fileName,
        storagePath,

        vendor: ui.vendor,
        invoiceNumber: ui.invoiceNumber,
        poNumber: ui.poNumber,
        invoiceDate: ui.invoiceDate,
        dueDate: ui.dueDate,
        postingDate: ui.postingDate,
        invoiceDateRaw: ui.invoiceDateRaw,
        dueDateRaw: ui.dueDateRaw,
        postingDateRaw: ui.postingDateRaw,
        totalAmount: ui.totalAmount,
        taxAmount: ui.taxAmount,

        items: ui.items,
        match,
      });

      results.push({
        id: crypto.randomUUID(),
        fileName,
        storagePath,

        status: match.status,
        vendor: ui.vendor,
        invoiceNumber: ui.invoiceNumber,
        poNumber: ui.poNumber,
        invoiceDate: ui.invoiceDate,
        dueDate: ui.dueDate,
        postingDate: ui.postingDate,
        invoiceDateRaw: ui.invoiceDateRaw,
        dueDateRaw: ui.dueDateRaw,
        postingDateRaw: ui.postingDateRaw,
        totalAmount: ui.totalAmount,
        taxAmount: ui.taxAmount,
        notes: ui.notes,
        items: ui.items,

        match,

        // ✅ add this so Step 2 can load it later
        invoiceId,
      } as UiResult);
    }

    return NextResponse.json({ ok: true, results });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
