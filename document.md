# Project Audit: `cym_po_billback`

Date: January 23, 2026  
Repo: `C:\Simcha\Apps\cym_po_billback`

## Executive Summary

This is a Next.js (App Router) + TypeScript app that ingests invoice PDFs, uploads them to Supabase Storage, extracts fields/line-items via Gemini, matches them to PO data in Supabase tables, and persists results for review in the UI.

The biggest risks are **security and access control**: the ingestion API endpoints use a **Supabase Service Role** client without verifying the caller, and the UI assumes invoice PDFs are in a **public storage bucket**. If deployed as-is, this can expose invoice documents and allow unauthorized users to write/read sensitive data.

## Stack / Structure (Observed)

- Frontend: Next.js `16.1.1`, React `19.2.3`, Tailwind v4, shadcn/radix UI components.
- Backend: Next.js Route Handlers under `src/app/api/*`.
- Data/Auth/Storage: Supabase (`@supabase/ssr`, `@supabase/supabase-js`).
- Invoice extraction: `@google/genai` (Gemini) + `pdf-parse` (text extraction).
- Key areas:
  - Ingestion routes: `src/app/api/invoice-ingestion/route.ts`, `src/app/api/invoice-extract-match/route.ts`
  - Core ingestion logic: `src/lib/invoice-ingestion/*`
  - Review UI (Supabase reads from browser): `src/app/(app)/invoice-ingestion/*`
  - Auth UI: `src/app/auth/login/page.tsx`

## Findings (Prioritized)

### Critical

1) **Unauthenticated API routes using Service Role credentials**
- `src/app/api/invoice-ingestion/route.ts` and `src/app/api/invoice-extract-match/route.ts` call `makeServiceSupabaseClient()` (Service Role key).
- There is **no authN/authZ check** in these routes (no `getUser()` verification, no role check, no internal secret).
- Impact: anyone who can hit these endpoints can:
  - upload PDFs to Storage,
  - trigger Gemini processing (cost/DoS risk),
  - write to `ingested_invoices` / `ingested_invoice_items`,
  - download arbitrary invoice PDFs via storage paths (in `invoice-extract-match`).

2) **Invoice PDFs appear to be stored/served from a public bucket**
- `src/app/(app)/invoice-ingestion/_hooks/pdf-source.ts` explicitly assumes a **public** bucket via `getPublicUrl`.
- `src/app/(app)/invoice-ingestion/_components/review-step.tsx` comment: “bucket is public now”.
- Impact: invoice PDFs are accessible by URL (data leak), and path-guessing becomes relevant.

### High

3) **Client-side direct reads from business tables without documented RLS**
- Browser code reads `ingested_invoices`, `purchased_products`, and `order_item` using the anon client:
  - `src/app/(app)/invoice-ingestion/_hooks/invoice-queue.ts`
  - `src/app/(app)/invoice-ingestion/_hooks/purchased-product.ts`
  - `src/app/(app)/invoice-ingestion/_hooks/order-items.ts`
- Without strict Supabase RLS policies (and per-user / per-tenant scoping), this can leak procurement/invoice data between users.
- Additionally, Service Role inserts don’t record `created_by`/tenant by default, making RLS harder.

4) **No rate limiting / quotas for expensive ingestion**
- Ingestion triggers PDF parsing + Gemini calls.
- Impact: runaway cost, throttling, and availability issues under load or abuse.

### Medium

5) **Missing environment variables in `.env.example`**
- Code requires `GEMINI_API_KEY` (`src/lib/invoice-ingestion/extract.ts`), but `.env.example` doesn’t include it.
- Impact: onboarding friction and misconfigured deployments.

6) **Request-size, file-type, and file-count validation is minimal**
- Server accepts any `File` from FormData and processes it; there’s no enforced:
  - maximum file size,
  - maximum number of files per request,
  - strict PDF-only checks,
  - malware scanning.
- Impact: memory pressure, timeouts, and abuse/operational risk.

7) **Long-running work happens inside request/response lifecycle**
- The ingestion route reads the entire file into memory, uploads, calls Gemini, matches, and writes DB—all before returning.
- Impact: timeouts in serverless environments, poor UX under load, and reduced reliability.

8) **Matching algorithm can be slow and DB-heavy**
- `src/lib/invoice-ingestion/match.ts` fetches candidate `purchased_products` then fetches order items per candidate (`N` queries).
- Uses `ilike` patterns that can force scans depending on schema/indexing.
- Impact: latency and DB cost as data grows.

9) **Data modeling is inconsistent (dates as text)**
- `invoice_date`, `due_date`, `posting_date` appear stored as text (see `invoice-queue.ts` comments).
- App already normalizes to ISO; raw values are also tracked.
- Impact: harder querying/reporting, inconsistent sorting, and validation gaps.

### Low

10) **README and Invoices page are boilerplate/placeholder**
- `README.md` is the Next.js template.
- `src/app/(app)/invoices/page.tsx` uses mock invoices and a placeholder currency format.
- Impact: onboarding confusion and incomplete product flows.

11) **“Middleware-like” file is present but not wired as Next middleware**
- `src/proxy.ts` looks like it was intended to be `src/middleware.ts` (has `export const config = { matcher: ... }`), but Next won’t auto-run it under that name.
- App layout auth gating exists (`src/app/(app)/layout.tsx`), but API routes still need protection.

## Recommended Improvements (Actionable)

### 0–2 days (highest ROI / stop-the-bleeding)

1) **Lock down API routes**
- Require authentication in `src/app/api/*`:
  - Create an anon `createServerClient` from `@supabase/ssr`, read cookies, call `supabase.auth.getUser()`.
  - Reject if no user, and implement role checks if needed.
- Prefer **not** using Service Role in request handlers unless absolutely necessary.
  - If you must: keep it server-only and add strict authZ + audit logging.

2) **Make invoice storage private**
- Make the `invoices` bucket private.
- Replace `getPublicUrl` usage with **signed URLs** (server-generated) or `download()` via an authenticated route.

3) **Add basic abuse controls**
- Enforce per-request limits: file type, max files, max size.
- Add rate limiting (per user/IP) and a Gemini cost guardrail (daily cap).

4) **Update `.env.example`**
- Add `GEMINI_API_KEY=` and any other required runtime env vars.

### 1–2 weeks (stability + correctness)

5) **Move ingestion to a background job**
- Convert ingestion to:
  - enqueue job + return job id immediately,
  - process in background (worker/queue),
  - persist progress and expose status polling/subscription.
- Benefits: fewer timeouts, better user feedback, safer retries.

6) **Improve matching performance**
- Batch DB reads (fetch all needed order_items once) or implement a Supabase SQL function/RPC that returns:
  - candidate POs + computed totals + relevant line items in one query.
- Add/verify indexes for PO lookup fields used by `eq/ilike`.

7) **Strengthen data model**
- Store normalized dates as `date` columns and keep raw text separately.
- Add `created_by` and `tenant_id` (if multi-tenant), enforce RLS.
- Add uniqueness constraints (e.g., `(storage_path)` or `(vendor, invoice_number, po_number)` depending on business rules).

### 1–2 months (quality + maintainability)

8) **Add tests and CI**
- Unit tests:
  - date parsing (`mapExtractionToUi`),
  - matching scoring logic,
  - storage-path handling.
- Integration tests:
  - API route auth checks,
  - ingestion end-to-end against a local Supabase instance.
- Add CI workflow: `lint`, `typecheck`, `build`, and test suite.

9) **Observability**
- Structured logs for ingestion (correlation id per file).
- Error reporting (e.g., Sentry) for route handlers + client.
- Track Gemini latency/cost, match score distributions, and failure rates.

10) **Documentation**
- Replace template README with:
  - setup steps (Supabase project, env vars),
  - local dev instructions,
  - schema/migrations expectations,
  - deployment notes.

## Concrete Code Hotspots (Where to Start)

- API authZ: `src/app/api/invoice-ingestion/route.ts`, `src/app/api/invoice-extract-match/route.ts`
- Service role client: `src/lib/invoice-ingestion/supabase.ts`
- Public PDF exposure: `src/app/(app)/invoice-ingestion/_hooks/pdf-source.ts`
- Client DB reads: `src/app/(app)/invoice-ingestion/_hooks/invoice-queue.ts`, `src/app/(app)/invoice-ingestion/_hooks/order-items.ts`, `src/app/(app)/invoice-ingestion/_hooks/purchased-product.ts`
- Matching DB patterns: `src/lib/invoice-ingestion/match.ts`

## Suggested Next Step

If you want, I can implement the first set of changes (API authentication + private storage with signed URLs + env cleanup) as an actual PR-sized patch and include a minimal RLS policy sketch for Supabase.

