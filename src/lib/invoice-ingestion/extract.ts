import { GoogleGenAI, Type } from "@google/genai";
import { createRequire } from "node:module";
import type { GeminiExtraction, UiLineItem } from "./types";

// pdf-parse is CommonJS
const require = createRequire(import.meta.url);
const pdfParse: (buffer: Buffer) => Promise<{ text?: string }> =
  require("pdf-parse");

function safeNumber(v: unknown): number | null {
  if (typeof v !== "number") return null;
  if (!Number.isFinite(v)) return null;
  return v;
}

function coerceNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number(v);
    return Number.isNaN(n) ? null : n;
  }
  return null;
}

function coerceString(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

type GlAccount = {
  code: string;
  name: string;
};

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

function rankGlCandidates(lineText: string, glAccounts: GlAccount[], limit = 10) {
  const scored = glAccounts
    .map((gl) => ({
      gl,
      score: tokenSimilarity(lineText, gl.name),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored.map((s) => s.gl);
}

function isValidGlCode(code: string | null, allowed: Set<string> | null): string | null {
  if (!code) return null;
  if (!allowed) return code;
  return allowed.has(code) ? code : null;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function isValidYmd(y: number, m: number, d: number): boolean {
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return false;
  if (y < 1900 || y > 2200) return false;
  if (m < 1 || m > 12) return false;
  if (d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function coerce2DigitYear(yy: number): number {
  // Conservative pivot: keep invoice dates in the likely modern range.
  if (yy >= 0 && yy <= 69) return 2000 + yy;
  if (yy >= 70 && yy <= 99) return 1900 + yy;
  return yy;
}

function monthIndexFromName(input: string): number | null {
  const s = input.trim().toLowerCase();
  const map: Record<string, number> = {
    jan: 1,
    january: 1,
    feb: 2,
    february: 2,
    mar: 3,
    march: 3,
    apr: 4,
    april: 4,
    may: 5,
    jun: 6,
    june: 6,
    jul: 7,
    july: 7,
    aug: 8,
    august: 8,
    sep: 9,
    sept: 9,
    september: 9,
    oct: 10,
    october: 10,
    nov: 11,
    november: 11,
    dec: 12,
    december: 12,
  };

  return map[s] ?? null;
}

function toIsoDate(y: number, m: number, d: number): string | null {
  if (!isValidYmd(y, m, d)) return null;
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

function parseDateToIso(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;

  // Already ISO date.
  {
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return toIsoDate(Number(m[1]), Number(m[2]), Number(m[3]));
  }

  // Slash or dash numeric dates (MM/DD/YYYY, DD/MM/YYYY, MM-DD-YYYY, etc.)
  {
    const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2}|\d{4})$/);
    if (m) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      const yy = Number(m[3]);
      const y = m[3].length === 2 ? coerce2DigitYear(yy) : yy;

      // Infer D/M vs M/D when possible; default to M/D (US).
      const likelyDmy = a > 12 && b <= 12;
      const likelyMdy = b > 12 && a <= 12;

      if (likelyDmy) return toIsoDate(y, b, a);
      if (likelyMdy) return toIsoDate(y, a, b);

      // Ambiguous (both <= 12): prefer M/D to match US vendor defaults.
      return toIsoDate(y, a, b);
    }
  }

  // "Jan 23 2026" / "January 23, 2026"
  {
    const m = s.match(
      /^([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?[,]?\s+(\d{4})$/
    );
    if (m) {
      const mm = monthIndexFromName(m[1]);
      if (!mm) return null;
      return toIsoDate(Number(m[3]), mm, Number(m[2]));
    }
  }

  // "23 Jan 2026" / "23 January 2026"
  {
    const m = s.match(
      /^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\s+(\d{4})$/
    );
    if (m) {
      const mm = monthIndexFromName(m[2]);
      if (!mm) return null;
      return toIsoDate(Number(m[3]), mm, Number(m[1]));
    }
  }

  // Last-chance parse. If it parses, take the UTC date part.
  const dt = new Date(s);
  if (!Number.isNaN(dt.getTime())) {
    return dt.toISOString().slice(0, 10);
  }

  return null;
}

function normalizeDateField(input: string | null | undefined): {
  iso: string | null;
  raw: string | null;
} {
  const raw = typeof input === "string" ? input.trim() : "";
  if (!raw) return { iso: null, raw: null };
  return { iso: parseDateToIso(raw), raw };
}

export function mapExtractionToUi(
  extraction: GeminiExtraction,
  allowedGlCodes?: Set<string>
): {
  vendor: string;
  invoiceNumber: string;
  poNumber: string;
  invoiceDate: string; // ISO YYYY-MM-DD or ""
  dueDate: string; // ISO YYYY-MM-DD or ""
  postingDate: string; // ISO YYYY-MM-DD or ""
  invoiceDateRaw: string | null;
  dueDateRaw: string | null;
  postingDateRaw: string | null;
  totalAmount: number | null;
  taxAmount: number | null;
  notes: string | null;
  items: UiLineItem[];
} {
  const lineItems = Array.isArray(extraction.line_items)
    ? extraction.line_items
    : [];

  const items: UiLineItem[] = lineItems
    .map((li, idx) => {
      const name = coerceString(li.name);
      const description = coerceString(li.description);
      const qty = coerceNumber(li.quantity);
      const unitPrice = coerceNumber(li.unit_price);
      const amount = coerceNumber(li.amount);
      const lineTotal =
        amount ?? (qty != null && unitPrice != null ? qty * unitPrice : null);

      return {
        name: name || null,
        description: description || name,
        qty,
        unitPrice,
        lineTotal,
        glCode: isValidGlCode(coerceString(li.gl_code) || null, allowedGlCodes ?? null),
        invoiceLineIndex: idx,
        extractedRaw: li ? (li as Record<string, unknown>) : null,
      };
    })
    .filter((x) => x.description.length > 0);

  const invoiceDate = normalizeDateField(extraction.invoice_date);
  const dueDate = normalizeDateField(extraction.due_date);
  const postingDate = normalizeDateField(extraction.posting_date);

  return {
    vendor: extraction.vendor_name?.trim() || "Unknown",
    invoiceNumber: extraction.invoice_number?.trim() || "",
    poNumber: extraction.po_number?.trim() || "",
    invoiceDate: invoiceDate.iso ?? "",
    dueDate: dueDate.iso ?? "",
    postingDate: postingDate.iso ?? "",
    invoiceDateRaw: invoiceDate.raw,
    dueDateRaw: dueDate.raw,
    postingDateRaw: postingDate.raw,
    totalAmount: safeNumber(extraction.total),
    taxAmount: safeNumber(extraction.tax),
    notes: extraction.notes ?? null,
    items,
  };
}

export async function assignGlCodesWithGemini(params: {
  lineItems: UiLineItem[];
  glAccounts: GlAccount[];
}): Promise<Array<{ index: number; gl_code: string | null }>> {
  const { lineItems, glAccounts } = params;

  if (lineItems.length === 0 || glAccounts.length === 0) return [];

  const apiKey = process.env.GEMINI_API_KEY ?? "";
  if (!apiKey) throw new Error("Missing GEMINI_API_KEY");

  const tasks = lineItems.map((li, idx) => {
    const text = `${li.name ?? ""} ${li.description ?? ""}`.trim();
    const candidates = rankGlCandidates(text, glAccounts, 10);
    return {
      index: idx,
      text,
      candidates,
    };
  });

  const ai = new GoogleGenAI({ apiKey });

  const prompt = `
You are assigning GL codes for invoice line items.

Rules:
- Use ONLY a gl_code from the provided candidates for that item.
- If no candidate clearly fits, return null.
- Return JSON only.

Items:
${JSON.stringify(tasks, null, 2)}
`.trim();

  const resp = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            index: { type: Type.NUMBER },
            gl_code: { type: Type.STRING },
          },
          required: ["index"],
        },
      },
    },
  });

  const rawJson = resp.text ?? "[]";
  try {
    const parsed = JSON.parse(rawJson) as Array<{ index: number; gl_code?: string | null }>;
    return parsed.map((row) => ({
      index: Number(row.index),
      gl_code: typeof row.gl_code === "string" ? row.gl_code.trim() : null,
    }));
  } catch {
    return [];
  }
}

export async function extractInvoiceWithGemini(params: {
  fileName: string;
  buffer: Buffer;
}) {
  const { fileName, buffer } = params;

  const apiKey = process.env.GEMINI_API_KEY ?? "";
  if (!apiKey) throw new Error("Missing GEMINI_API_KEY");

  const isVisionEnabled =
    String(process.env.ENABLE_GEMINI_VISION_PDF ?? "").trim() === "true";

  const ai = new GoogleGenAI({ apiKey });

  async function extractFromText(text: string): Promise<GeminiExtraction> {
    const prompt = `
Extract invoice data from the text below.

Rules:
- Return JSON only.
- line_items is REQUIRED (can be empty only if truly not present).
- Do NOT guess values. Use null if unknown.
- Keep numbers as numbers (no currency symbols).
- line_items fields: name, description, quantity, unit_price, amount, sku, gl_code (null if missing).
- Extract date fields when present: invoice_date, due_date, posting_date (keep as text).
- Extract tax when present (e.g. "Tax", "Sales Tax", "VAT") as a number.

Invoice text:
${text.slice(0, 14000)}
`.trim();

    const resp = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            vendor_name: { type: Type.STRING },
            invoice_number: { type: Type.STRING },
            po_number: { type: Type.STRING },
            invoice_date: { type: Type.STRING },
            due_date: { type: Type.STRING },
            posting_date: { type: Type.STRING },
            total: { type: Type.NUMBER },
            tax: { type: Type.NUMBER },
            currency: { type: Type.STRING },
            line_items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  description: { type: Type.STRING },
                  quantity: { type: Type.NUMBER },
                  unit_price: { type: Type.NUMBER },
                  amount: { type: Type.NUMBER },
                  sku: { type: Type.STRING },
                  gl_code: { type: Type.STRING },
                },
                required: ["description"],
              },
            },
            notes: { type: Type.STRING },
          },
          required: ["line_items"],
        },
      },
    });

    const rawJson = resp.text ?? "{}";

    try {
      return JSON.parse(rawJson) as GeminiExtraction;
    } catch {
      return {
        vendor_name: null,
        invoice_number: null,
        po_number: null,
        invoice_date: null,
        due_date: null,
        posting_date: null,
        total: null,
        tax: null,
        currency: null,
        line_items: [],
        notes: "Gemini returned invalid JSON (parse failed).",
      };
    }
  }

  async function extractFromPdf(bufferData: Buffer): Promise<GeminiExtraction> {
    const base64 = bufferData.toString("base64");
    const prompt = `
Extract invoice data from the provided PDF.

Rules:
- Return JSON only.
- line_items is REQUIRED (can be empty only if truly not present).
- Do NOT guess values. Use null if unknown.
- Keep numbers as numbers (no currency symbols).
- line_items fields: name, description, quantity, unit_price, amount, sku, gl_code (null if missing).
- Extract date fields when present: invoice_date, due_date, posting_date (keep as text).
- Extract tax when present (e.g. "Tax", "Sales Tax", "VAT") as a number.
`.trim();

    const resp = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [
        {
          role: "user",
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: "application/pdf",
                data: base64,
              },
            },
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            vendor_name: { type: Type.STRING },
            invoice_number: { type: Type.STRING },
            po_number: { type: Type.STRING },
            invoice_date: { type: Type.STRING },
            due_date: { type: Type.STRING },
            posting_date: { type: Type.STRING },
            total: { type: Type.NUMBER },
            tax: { type: Type.NUMBER },
            currency: { type: Type.STRING },
            line_items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  description: { type: Type.STRING },
                  quantity: { type: Type.NUMBER },
                  unit_price: { type: Type.NUMBER },
                  amount: { type: Type.NUMBER },
                  sku: { type: Type.STRING },
                  gl_code: { type: Type.STRING },
                },
                required: ["description"],
              },
            },
            notes: { type: Type.STRING },
          },
          required: ["line_items"],
        },
      },
    });

    const rawJson = resp.text ?? "{}";

    try {
      const parsed = JSON.parse(rawJson) as GeminiExtraction;
      return { ...parsed, notes: parsed.notes ?? "Extracted via vision (PDF)." };
    } catch {
      return {
        vendor_name: null,
        invoice_number: null,
        po_number: null,
        invoice_date: null,
        due_date: null,
        posting_date: null,
        total: null,
        tax: null,
        currency: null,
        line_items: [],
        notes: "Gemini returned invalid JSON (vision parse failed).",
      };
    }
  }

  // 1) Parse text from PDF (fast + cheap)
  let text = "";
  const isPdf = fileName.toLowerCase().endsWith(".pdf");
  if (isPdf) {
    const parsed = await pdfParse(buffer);
    text = (parsed.text ?? "").trim();
  }

  // If scanned PDF = no text
  if (!text) {
    if (isVisionEnabled && isPdf) {
      const extraction = await extractFromPdf(buffer);
      if (extraction.line_items.length === 0 && !extraction.notes) {
        extraction.notes = "No readable PDF text found. Vision extraction returned empty.";
      }
      return { extraction };
    }

    const extraction: GeminiExtraction = {
      vendor_name: null,
      invoice_number: null,
      po_number: null,
      invoice_date: null,
      due_date: null,
      posting_date: null,
      total: null,
      tax: null,
      currency: null,
      line_items: [],
      notes: isPdf
        ? "No readable PDF text found. Vision fallback disabled."
        : "No readable text found.",
    };
    return { extraction };
  }

  // 2) Gemini extraction
  const extraction = await extractFromText(text);
  return { extraction };
}
