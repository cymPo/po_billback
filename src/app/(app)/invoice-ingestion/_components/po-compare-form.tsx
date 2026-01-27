"use client";

import * as React from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import { usePurchasedProduct } from "../_hooks/purchased-product";
import { useVendorInfo } from "../_hooks/vendor-info";
import { usePoOrderItemsTotal } from "../_hooks/po-order-items-total";
import { usePurchasedProductsList } from "../_hooks/purchased-products";
import { createClient } from "@/utils/supabase/client";

export type ExtractedHeader = {
    vendor?: string | null;
    invoiceNumber?: string | null;
    poNumber?: string | null;
    invoiceDate?: string | null;
    dueDate?: string | null;
    postingDate?: string | null;
    totalAmount?: number | null;
    taxAmount?: number | null;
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

export function PoCompareForm({
    extracted,
    invoiceId,
    onLinked,
}: {
    extracted: ExtractedHeader;
    invoiceId: string | null | undefined;
    onLinked?: () => void;
}) {
    const matchId = extracted.matchedPurchasedProductId?.trim()
        ? extracted.matchedPurchasedProductId.trim()
        : null;

    const [manualMatchId, setManualMatchId] = React.useState<string | null>(null);
    const effectiveMatchId = manualMatchId ?? matchId;

    const po = usePurchasedProduct(effectiveMatchId);
    const poList = usePurchasedProductsList(800, !effectiveMatchId);
    const supabase = React.useMemo(() => createClient(), []);

    const [poQuery, setPoQuery] = React.useState("");
    const [visibleCount, setVisibleCount] = React.useState(120);
    const [linkingId, setLinkingId] = React.useState<string | null>(null);
    const [linkError, setLinkError] = React.useState<string | null>(null);

    React.useEffect(() => {
        setManualMatchId(null);
        setPoQuery("");
        setVisibleCount(120);
        setLinkError(null);
    }, [matchId, invoiceId]);

    const filteredPoList = React.useMemo(() => {
        const term = poQuery.trim().toLowerCase();
        if (!term) return poList.items;
        return poList.items.filter((po) => {
            const hay = [
                po.poNumber,
                po.vendorName,
                po.createdDate,
                po.uploadedDate,
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();
            return hay.includes(term);
        });
    }, [poList.items, poQuery]);

    const visiblePoList = React.useMemo(
        () => filteredPoList.slice(0, visibleCount),
        [filteredPoList, visibleCount]
    );

    async function attachPoItemsToInvoice(poId: string, invoiceId: string) {
        const poRes = await supabase
            .from("purchased_products")
            .select("order_items")
            .eq("id", poId)
            .maybeSingle();

        if (poRes.error) {
            throw new Error(poRes.error.message);
        }

        const orderIdsRaw = poRes.data?.order_items;
        const orderIds = Array.isArray(orderIdsRaw)
            ? orderIdsRaw.filter((x): x is string => typeof x === "string")
            : [];

        if (orderIds.length === 0) return;

        const existingRes = await supabase
            .from("ingested_invoice_items")
            .select("matched_order_item_id,invoice_line_index")
            .eq("invoice_id", invoiceId);

        if (existingRes.error) {
            throw new Error(existingRes.error.message);
        }

        const existing = (existingRes.data ?? []) as Array<{
            matched_order_item_id: string | null;
            invoice_line_index: number | null;
        }>;

        const existingMatched = new Set(
            existing
                .map((row) => (typeof row.matched_order_item_id === "string" ? row.matched_order_item_id : ""))
                .filter(Boolean)
        );

        const startIndex =
            existing.reduce((max, row) => {
                return typeof row.invoice_line_index === "number"
                    ? Math.max(max, row.invoice_line_index)
                    : max;
            }, -1) + 1;

        const idsToFetch = orderIds.filter((id) => !existingMatched.has(id));
        if (idsToFetch.length === 0) return;

        const itemsRes = await supabase
            .from("order_item")
            .select("unique_id,product_name,comment,quantity,final_price,final_total")
            .in("unique_id", idsToFetch);

        if (itemsRes.error) {
            throw new Error(itemsRes.error.message);
        }

        const byId = new Map<string, Record<string, unknown>>();
        for (const row of (itemsRes.data ?? []) as Record<string, unknown>[]) {
            const id = typeof row.unique_id === "string" ? row.unique_id : "";
            if (id) byId.set(id, row);
        }

        const payload = idsToFetch
            .map((id, idx) => {
                const row = byId.get(id);
                if (!row) return null;

                const qty = typeof row.quantity === "number" ? row.quantity : null;
                const unitPrice = typeof row.final_price === "number" ? row.final_price : null;
                const lineTotal =
                    typeof row.final_total === "number"
                        ? row.final_total
                        : qty != null && unitPrice != null
                            ? qty * unitPrice
                            : null;

                const name =
                    typeof row.product_name === "string" ? row.product_name.trim() : "";
                const comment =
                    typeof row.comment === "string" ? row.comment.trim() : "";
                const description = comment || name || "PO item";

                return {
                    invoice_id: invoiceId,
                    name: name || null,
                    description,
                    qty,
                    unit_price: unitPrice,
                    line_total: lineTotal,
                    include: true,
                    matched_order_item_id: id,
                    po_unit_price: unitPrice,
                    po_line_total: lineTotal,
                    invoice_line_index: startIndex + idx,
                    extracted_raw: { source: "po", order_item: row },
                };
            })
            .filter(Boolean) as Array<Record<string, unknown>>;

        if (payload.length === 0) return;

        const insertRes = await supabase
            .from("ingested_invoice_items")
            .insert(payload);

        if (insertRes.error) {
            throw new Error(insertRes.error.message);
        }
    }

    async function linkToPo(poId: string, poNumber: string) {
        if (!invoiceId) {
            setLinkError("Select an invoice first.");
            return;
        }

        setLinkingId(poId);
        setLinkError(null);

        const res = await supabase
            .from("ingested_invoices")
            .update({
                matched_purchased_product_id: poId,
                po_number: poNumber || null,
            })
            .eq("id", invoiceId);

        if (res.error) {
            setLinkError(res.error.message);
            setLinkingId(null);
            return;
        }

        try {
            await attachPoItemsToInvoice(poId, invoiceId);
        } catch (err) {
            setLinkError(err instanceof Error ? err.message : "Failed to load PO items.");
        }

        setManualMatchId(poId);
        setLinkingId(null);
        if (onLinked) onLinked();
    }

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
    const poTotalWithTax =
        typeof poTotal === "number" && typeof extracted.taxAmount === "number"
            ? poTotal + extracted.taxAmount
            : null;

    const poStatus = po.data ? getString(po.data, ["order_status", "cart_order_status"]) : "";
    const poConfirmation = po.data ? getString(po.data, ["confirmation_number"]) : "";

    const [local, setLocal] = React.useState<{
        vendor: string;
        invoiceNumber: string;
        poNumber: string;
        invoiceDate: string;
        dueDate: string;
        postingDate: string;
        totalAmountText: string; // numeric string (no $)
        taxAmountText: string; // numeric string (no $)
    }>({
        vendor: extracted.vendor ?? "",
        invoiceNumber: extracted.invoiceNumber ?? "",
        poNumber: extracted.poNumber ?? "",
        invoiceDate: extracted.invoiceDate ?? "",
        dueDate: extracted.dueDate ?? "",
        postingDate: extracted.postingDate ?? "",
        totalAmountText: extracted.totalAmount != null ? fmtNumber2(extracted.totalAmount) : "",
        taxAmountText: extracted.taxAmount != null ? fmtNumber2(extracted.taxAmount) : "",
    });

    React.useEffect(() => {
        setLocal({
            vendor: extracted.vendor ?? "",
            invoiceNumber: extracted.invoiceNumber ?? "",
            poNumber: extracted.poNumber ?? "",
            invoiceDate: extracted.invoiceDate ?? "",
            dueDate: extracted.dueDate ?? "",
            postingDate: extracted.postingDate ?? "",
            totalAmountText: extracted.totalAmount != null ? fmtNumber2(extracted.totalAmount) : "",
            taxAmountText: extracted.taxAmount != null ? fmtNumber2(extracted.taxAmount) : "",
        });
    }, [
        extracted.vendor,
        extracted.invoiceNumber,
        extracted.poNumber,
        extracted.invoiceDate,
        extracted.dueDate,
        extracted.postingDate,
        extracted.totalAmount,
        extracted.taxAmount,
    ]);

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
                    {effectiveMatchId ? (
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
                    label="Due date"
                    extracted={local.dueDate}
                    onChange={(v) => setLocal((p) => ({ ...p, dueDate: v }))}
                    poValue={""}
                    hint="Due date may be missing on PO"
                />

                <CompareRow
                    label="Posting date"
                    extracted={local.postingDate}
                    onChange={(v) => setLocal((p) => ({ ...p, postingDate: v }))}
                    poValue={""}
                    hint="Posting date may be missing on PO"
                />

                <CompareRow
                    label="Total amount"
                    extracted={local.totalAmountText}
                    onChange={(v) =>
                        setLocal((p) => ({ ...p, totalAmountText: sanitizeMoneyText(v) }))
                    }
                    poValue={fmtNumber2(poTotalWithTax ?? poTotal)}
                    prefix="$"
                    poPrefix="$"
                    hint={
                        poTotal === null
                            ? "PO total not found. (Order items total or raw total missing)"
                            : poTotalWithTax !== null
                                ? "Computed from " +
                                poItemsTotal.itemCount +
                                " order items + extracted tax"
                                : poItemsTotal.total !== null
                                    ? "Computed from " + poItemsTotal.itemCount + " order items"
                                    : "Using purchased_products.raw (fallback)"
                    }
                />

                <CompareRow
                    label="Tax"
                    extracted={local.taxAmountText}
                    onChange={(v) =>
                        setLocal((p) => ({ ...p, taxAmountText: sanitizeMoneyText(v) }))
                    }
                    poValue={""}
                    prefix="$"
                    hint="PO line items don't include tax"
                />
            </div>

            {!effectiveMatchId ? (
                <div className="mt-4 rounded-2xl border bg-muted/30 p-4">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <div className="text-sm font-medium">Manually link PO</div>
                            <div className="text-xs text-muted-foreground">
                                Pick a PO to link when the invoice didn’t match automatically.
                            </div>
                        </div>
                        <Button
                            variant="outline"
                            size="sm"
                            className="self-start sm:self-auto"
                            onClick={() => poList.refresh()}
                            disabled={poList.loading}
                        >
                            Refresh list
                        </Button>
                    </div>

                    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                        <Input
                            value={poQuery}
                            onChange={(e) => {
                                setPoQuery(e.target.value);
                                setVisibleCount(120);
                            }}
                            placeholder="Search PO number or vendor..."
                            className="rounded-xl"
                        />
                        {poQuery ? (
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setPoQuery("")}
                                className="self-start sm:self-auto"
                            >
                                Clear
                            </Button>
                        ) : null}
                    </div>

                    <div
                        className="mt-3 max-h-[260px] overflow-auto rounded-xl border bg-background"
                        onScroll={(event) => {
                            const el = event.currentTarget;
                            if (el.scrollTop + el.clientHeight >= el.scrollHeight - 32) {
                                setVisibleCount((prev) =>
                                    Math.min(prev + 120, filteredPoList.length)
                                );
                            }
                        }}
                    >
                        {poList.loading ? (
                            <div className="p-3 text-xs text-muted-foreground">Loading PO list…</div>
                        ) : poList.error ? (
                            <div className="p-3 text-xs text-destructive">{poList.error}</div>
                        ) : visiblePoList.length === 0 ? (
                            <div className="p-3 text-xs text-muted-foreground">
                                No matching POs found.
                            </div>
                        ) : (
                            visiblePoList.map((po) => {
                                const label = po.poNumber ? `PO #${po.poNumber}` : "PO —";
                                return (
                                    <div
                                        key={po.id}
                                        className="flex items-center justify-between gap-3 border-b px-3 py-2 last:border-b-0"
                                    >
                                        <div className="min-w-0">
                                            <div className="text-sm font-medium">{label}</div>
                                            <div className="truncate text-xs text-muted-foreground">
                                                {po.vendorName || "Unknown vendor"}
                                            </div>
                                        </div>
                                        <Button
                                            size="sm"
                                            className="shrink-0"
                                            onClick={() => linkToPo(po.id, po.poNumber)}
                                            disabled={Boolean(linkingId)}
                                        >
                                            {linkingId === po.id ? "Linking…" : "Link"}
                                        </Button>
                                    </div>
                                );
                            })
                        )}
                    </div>

                    {filteredPoList.length > visiblePoList.length ? (
                        <div className="mt-2 text-[11px] text-muted-foreground">
                            Showing {visiblePoList.length} of {filteredPoList.length} POs. Scroll to load
                            more.
                        </div>
                    ) : null}

                    {linkError ? (
                        <div className="mt-2 text-xs text-destructive">{linkError}</div>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
}
