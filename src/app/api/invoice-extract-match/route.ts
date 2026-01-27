import { NextResponse } from "next/server";

import { makeServiceSupabaseClient } from "@/lib/invoice-ingestion/supabase";
import {
  extractInvoiceWithGemini,
  mapExtractionToUi,
  assignGlCodesWithGemini,
} from "@/lib/invoice-ingestion/extract";
import { matchInvoiceToPurchasedProducts } from "@/lib/invoice-ingestion/match";
import { saveIngestedInvoice } from "@/lib/invoice-ingestion/persist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = {
  fileName: string;
  storagePath: string;
};

type GlAccount = { code: string; name: string };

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

    const body = (await req.json()) as Partial<Body>;
    const fileName = body.fileName?.trim() ?? "";
    const storagePath = body.storagePath?.trim() ?? "";

    if (!fileName || !storagePath) {
      return NextResponse.json(
        { ok: false, error: "Missing fileName or storagePath" },
        { status: 400 }
      );
    }

    // 1) Download PDF from Supabase Storage
    const dl = await supabase.storage.from("invoices").download(storagePath);

    if (dl.error || !dl.data) {
      return NextResponse.json(
        {
          ok: false,
          error: `Storage download failed: ${dl.error?.message ?? "Unknown"}`,
        },
        { status: 500 }
      );
    }

    const ab = await dl.data.arrayBuffer();
    const buffer = Buffer.from(ab);

    // 2) Extract via Gemini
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

    // 3) Match to purchased_products + order_item
    const match = await matchInvoiceToPurchasedProducts({
      supabase,
      poNumber: ui.poNumber,
      vendorText: ui.vendor,
      invoiceTotal: ui.totalAmount,
      invoiceItems: ui.items,
    });

    // 4) Save to DB tables (ingested_invoices + ingested_invoice_items)
    await saveIngestedInvoice({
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

    // 5) Return result for UI row update
    return NextResponse.json({
      ok: true,
      result: {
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
        totalAmount: ui.totalAmount,
        taxAmount: ui.taxAmount,
        confidence: match.score,
        notes: ui.notes,
        items: ui.items,

        match,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown server error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
