"use client";

import * as React from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

import { usePurchasedProduct } from "../_hooks/purchased-product";
import { useVendorInfo } from "../_hooks/vendor-info";
import { usePoOrderItemsTotal } from "../_hooks/po-order-items-total";

export type ExtractedHeader = {
    vendor?: string | null;
    invoiceNumber?: string | null;
    poNumber?: string | null;
    invoiceDate?: string | null;
    totalAmount?: number | null;
    matchedPurchasedProductId?: string | null;
};

function toText(v: unknown): string {
    if (v === null || v === undefined) return "";
    if (typeof v === "string") return v;
    if (typeof v === "number") return String(v);
    return "";
}

function getString(row: Record<string, unknown>, keys: string[]): string {
    for (const k of keys) {
        const s = toText(row[k]).trim();
        if (s) return s;
    }
    return "";
}

function getNumber(row: Record<string, unknown>, keys: string[]): number | null {
    for (const k of keys) {
        const v = row[k];
        if (typeof v === "number" && !Number.isNaN(v)) return v;
        if (typeof v === "string") {
            const n = Number(v);
            if (!Number.isNaN(n)) return n;
        }
    }
    return null;
}

function fmtNumber2(n: number | null | undefined): string {
    if (typeof n !== "number" || Number.isNaN(n)) return "";
    return n.toFixed(2);
}

function normalizeVendorName(input: string): string {
    let s = input.toLowerCase().trim();

    // strip protocol + www
    s = s.replace(/^https?:\/\/(www\.)?/, "");

    // strip common tlds
    s = s.replace(/\.(com|ph|net|io|co|org|biz)\b/g, "");

    // punctuation -> spaces
    s = s.replace(/[^A-Za-z0-9]+/g, " ");

    // remove filler/legal words
    s = s
        .replace(/\b(the)\b/g, " ")
        .replace(/\b(inc|llc|ltd|corp|corporation|company|co|incorporated)\b/g, " ")
        .replace(/\b(online|store|stores|shop|shopping|marketplace)\b/g, " ");

    s = s.replace(/\s+/g, " ").trim();

    // canonical aliases
    const noSpace = s.replace(/\s+/g, "");
    if (noSpace === "homedepot" || noSpace === "thehomedepot") return "homedepot";
    if (noSpace === "amazon" || noSpace === "amazonmarketplace") return "amazon";

    return s;
}

function isSimilarVendor(a: string, b: string): boolean {
    const na = normalizeVendorName(a);
    const nb = normalizeVendorName(b);

    if (!na || !nb) return false;

    const ca = na.replace(/\s+/g, "");
    const cb = nb.replace(/\s+/g, "");
    if (ca === cb) return true;

    if (ca.includes(cb) || cb.includes(ca)) return true;

    // token overlap (Jaccard)
    const ta = new Set(na.split(" ").filter(Boolean));
    const tb = new Set(nb.split(" ").filter(Boolean));
    const intersection = [...ta].filter((t) => tb.has(t)).length;
    const union = new Set([...ta, ...tb]).size;

    return union > 0 && intersection / union >= 0.6;
}

function normalizePoNumber(input: string): string {
    return input.replace(/\s+/g, "").trim();
}

function CompareRow({
    label,
    extracted,
    onChange,
    poValue,
    hint,
    differentWhen,
    prefix,
    poPrefix,
}: {
    label: string;
    extracted: string;
    onChange: (v: string) => void;
    poValue: string;
    hint?: string;
    differentWhen?: (a: string, b: string) => boolean;
    prefix?: string; // for extracted input (e.g. "$")
    poPrefix?: string; // for matched PO input
}) {
    const shouldDiff = differentWhen ?? ((a, b) => a.trim() !== b.trim());
    const diff =
        extracted.trim() !== "" &&
        poValue.trim() !== "" &&
        shouldDiff(extracted, poValue);

    return (
        <div className="grid gap-2 md:grid-cols-[180px_1fr_1fr] md:items-center">
            <div className="space-y-0.5">
                <Label className="text-xs text-muted-foreground">{label}</Label>
                {hint ? <div className="text-[11px] text-muted-foreground">{hint}</div> : null}
            </div>

            <div className="relative">
                {prefix ? (
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                        {prefix}
                    </span>
                ) : null}
                <Input
                    value={extracted}
                    onChange={(e) => onChange(e.target.value)}
                    className={
                        "rounded-xl " +
                        (prefix ? "pl-7 " : "") +
                        (diff ? "border-amber-400 focus-visible:ring-amber-400" : "")
                    }
                    placeholder="—"
                    inputMode={prefix ? "decimal" : undefined}
                />
                {diff ? (
                    <Badge
                        variant="secondary"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px]"
                    >
                        Different
                    </Badge>
                ) : null}
            </div>

            <div className="relative">
                {poPrefix ? (
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                        {poPrefix}
                    </span>
                ) : null}
                <Input
                    value={poValue}
                    readOnly
                    disabled
                    className={"rounded-xl " + (poPrefix ? "pl-7 " : "")}
                    placeholder="—"
                />
            </div>
        </div>
    );
}

function sanitizeMoneyText(v: string): string {
    // keep digits + one dot
    const raw = v.replace(/[^\d.]/g, "");
    const parts = raw.split(".");
    if (parts.length <= 1) return raw;
    return parts[0] + "." + parts.slice(1).join("");
}

export function PoCompareForm({ extracted }: { extracted: ExtractedHeader }) {
    const matchId = extracted.matchedPurchasedProductId?.trim()
        ? extracted.matchedPurchasedProductId.trim()
        : null;

    const po = usePurchasedProduct(matchId);

    const rawObj = React.useMemo(() => {
        const r = po.data ? (po.data["raw"] as unknown) : null;
        return r && typeof r === "object" && !Array.isArray(r)
            ? (r as Record<string, unknown>)
            : null;
    }, [po.data]);

    // Vendor: purchased_products.purchased_vendor_id (bubble id) -> bubble_vendors_info.bubble_id
    const vendorBubbleId = po.data ? getString(po.data, ["purchased_vendor_id"]) : "";
    const vendorInfo = useVendorInfo(vendorBubbleId ? vendorBubbleId : null);

    const poVendorName = vendorInfo.data
        ? getString(vendorInfo.data, [
            "vendor_name",
            "name",
            "company_name",
            "display_name",
            "title",
        ])
        : "";

    const poVendor =
        poVendorName ||
        vendorBubbleId ||
        (rawObj ? getString(rawObj, ["vendor", "vendor_name"]) : "");

    const poNumber = po.data
        ? getString(po.data, ["po_number"]) ||
        (rawObj ? getString(rawObj, ["po_number", "poNumber", "number"]) : "")
        : "";

    const poDate = po.data
        ? getString(po.data, ["created_date", "uploaded_date", "inserted_at", "updated_at"])
        : "";

    const rawTotal = rawObj
        ? getNumber(rawObj, ["total", "total_amount", "totalAmount", "amount", "grand_total"])
        : null;

    const poOrderItemIds = React.useMemo(() => {
        const v = po.data ? po.data["order_items"] : null;
        if (!Array.isArray(v)) return [];
        return (v as unknown[]).filter((x): x is string => typeof x === "string");
    }, [po.data]);

    const poItemsTotal = usePoOrderItemsTotal(poOrderItemIds);

    // prefer computed total, fallback to raw
    const poTotal = typeof poItemsTotal.total === "number" ? poItemsTotal.total : rawTotal;

    const poStatus = po.data ? getString(po.data, ["order_status", "cart_order_status"]) : "";
    const poConfirmation = po.data ? getString(po.data, ["confirmation_number"]) : "";

    const [local, setLocal] = React.useState<{
        vendor: string;
        invoiceNumber: string;
        poNumber: string;
        invoiceDate: string;
        totalAmountText: string; // numeric string (no $)
    }>({
        vendor: extracted.vendor ?? "",
        invoiceNumber: extracted.invoiceNumber ?? "",
        poNumber: extracted.poNumber ?? "",
        invoiceDate: extracted.invoiceDate ?? "",
        totalAmountText: extracted.totalAmount != null ? fmtNumber2(extracted.totalAmount) : "",
    });

    React.useEffect(() => {
        setLocal({
            vendor: extracted.vendor ?? "",
            invoiceNumber: extracted.invoiceNumber ?? "",
            poNumber: extracted.poNumber ?? "",
            invoiceDate: extracted.invoiceDate ?? "",
            totalAmountText: extracted.totalAmount != null ? fmtNumber2(extracted.totalAmount) : "",
        });
    }, [extracted.vendor, extracted.invoiceNumber, extracted.poNumber, extracted.invoiceDate, extracted.totalAmount]);

    return (
        <div className="rounded-2xl border p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                    <div className="text-sm font-medium">Extracted vs matched PO</div>
                    <div className="text-xs text-muted-foreground">
                        Left is editable extracted values. Right is from purchased_products + bubble_vendors_info.
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {matchId ? (
                        <Badge variant="secondary" className="rounded-xl">
                            Matched
                        </Badge>
                    ) : (
                        <Badge variant="outline" className="rounded-xl">
                            No match
                        </Badge>
                    )}

                    {po.loading ? <span className="text-xs text-muted-foreground">Loading PO…</span> : null}
                    {po.error ? <span className="text-xs text-destructive">{po.error}</span> : null}

                    {vendorInfo.loading ? (
                        <span className="text-xs text-muted-foreground">Loading vendor…</span>
                    ) : null}
                    {vendorInfo.error ? (
                        <span className="text-xs text-destructive">{vendorInfo.error}</span>
                    ) : null}

                    {poItemsTotal.loading ? (
                        <span className="text-xs text-muted-foreground">Computing total…</span>
                    ) : null}
                    {poItemsTotal.error ? (
                        <span className="text-xs text-destructive">{poItemsTotal.error}</span>
                    ) : null}
                </div>
            </div>

            <div className="mt-4 hidden md:grid md:grid-cols-[180px_1fr_1fr] md:items-center">
                <div />
                <div className="text-xs font-medium text-muted-foreground">Extracted</div>
                <div className="text-xs font-medium text-muted-foreground">Matched PO</div>
            </div>

            <div className="mt-3 space-y-3">
                <div className="grid gap-2 md:grid-cols-[180px_1fr_1fr] md:items-center">
                    <div className="space-y-0.5">
                        <Label className="text-xs text-muted-foreground">PO status</Label>
                    </div>
                    <Input value={""} readOnly disabled className="rounded-xl" placeholder="—" />
                    <Input value={poStatus} readOnly disabled className="rounded-xl" placeholder="—" />
                </div>

                <div className="grid gap-2 md:grid-cols-[180px_1fr_1fr] md:items-center">
                    <div className="space-y-0.5">
                        <Label className="text-xs text-muted-foreground">Confirmation #</Label>
                    </div>
                    <Input value={""} readOnly disabled className="rounded-xl" placeholder="—" />
                    <Input value={poConfirmation} readOnly disabled className="rounded-xl" placeholder="—" />
                </div>

                <CompareRow
                    label="Vendor"
                    extracted={local.vendor}
                    onChange={(v) => setLocal((p) => ({ ...p, vendor: v }))}
                    poValue={poVendor}
                    differentWhen={(a, b) => !isSimilarVendor(a, b)}
                    hint="Uses similarity (e.g., Amazon.com vs Amazon; The Home Depot vs Home Depot)"
                />

                <CompareRow
                    label="PO #"
                    extracted={local.poNumber}
                    onChange={(v) => setLocal((p) => ({ ...p, poNumber: v }))}
                    poValue={poNumber}
                    differentWhen={(a, b) => normalizePoNumber(a) !== normalizePoNumber(b)}
                />

                <CompareRow
                    label="Invoice #"
                    extracted={local.invoiceNumber}
                    onChange={(v) => setLocal((p) => ({ ...p, invoiceNumber: v }))}
                    poValue={""}
                    hint="PO may not have invoice #"
                />

                <CompareRow
                    label="Invoice date"
                    extracted={local.invoiceDate}
                    onChange={(v) => setLocal((p) => ({ ...p, invoiceDate: v }))}
                    poValue={poDate}
                    hint="PO date shown as created/uploaded timestamp"
                />

                <CompareRow
                    label="Total amount"
                    extracted={local.totalAmountText}
                    onChange={(v) =>
                        setLocal((p) => ({ ...p, totalAmountText: sanitizeMoneyText(v) }))
                    }
                    poValue={fmtNumber2(poTotal)}
                    prefix="$"
                    poPrefix="$"
                    hint={
                        poTotal === null
                            ? "PO total not found. (Order items total or raw total missing)"
                            : poItemsTotal.total !== null
                                ? "Computed from " + poItemsTotal.itemCount + " order items"
                                : "Using purchased_products.raw (fallback)"
                    }
                />
            </div>
        </div>
    );
}
