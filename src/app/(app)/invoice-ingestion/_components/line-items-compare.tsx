"use client";

import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";

import { useIngestedInvoiceItems } from "../_hooks/ingested-invoice-items";
import { useOrderItems } from "../_hooks/order-items";

function s(v: unknown): string {
    return typeof v === "string" ? v : "";
}

function n(v: unknown): number | null {
    if (typeof v === "number" && !Number.isNaN(v)) return v;
    if (typeof v === "string") {
        const num = Number(v);
        return Number.isNaN(num) ? null : num;
    }
    return null;
}

function money(v: number | null | undefined): string {
    if (typeof v !== "number" || Number.isNaN(v)) return "—";
    return `$${v.toFixed(2)}`;
}

function bestString(row: Record<string, unknown>, keys: string[]): string {
    for (const k of keys) {
        const v = row[k];
        const t = typeof v === "string" ? v.trim() : "";
        if (t) return t;
    }
    return "";
}

function bestNumber(row: Record<string, unknown>, keys: string[]): number | null {
    for (const k of keys) {
        const v = row[k];
        const num = n(v);
        if (num !== null) return num;
    }
    return null;
}

type NormalizedLine = {
    id: string;
    title: string;
    qty: number | null;
    unitPrice: number | null;
    lineTotal: number | null;
    raw: Record<string, unknown>;
};

function normalizeInvoiceItem(row: Record<string, unknown>): NormalizedLine {
    const id = s(row.id) || s(row.unique_id) || s(row.item_id) || "";

    const title =
        bestString(row, ["description", "item_description", "name", "title", "product_name", "sku"]) ||
        "(No description)";

    const qty = bestNumber(row, ["quantity", "qty", "count"]);
    const unitPrice = bestNumber(row, ["unit_price", "price", "unitPrice", "rate"]);

    const directTotal = bestNumber(row, ["line_total", "total", "amount", "final_total"]);
    const lineTotal =
        directTotal !== null
            ? directTotal
            : qty !== null && unitPrice !== null
                ? qty * unitPrice
                : null;

    return { id, title, qty, unitPrice, lineTotal, raw: row };
}

function normalizeOrderItem(row: Record<string, unknown>): NormalizedLine {
    const id = s(row.unique_id) || s(row.id) || "";

    const title =
        bestString(row, ["title", "name", "product_name", "description", "sku"]) ||
        "(No description)";

    const qty = bestNumber(row, ["quantity", "qty"]);
    const unitPrice = bestNumber(row, ["final_price", "unit_price", "price"]);

    const directTotal = bestNumber(row, ["final_total", "line_total", "total", "amount"]);
    const lineTotal =
        directTotal !== null
            ? directTotal
            : qty !== null && unitPrice !== null
                ? qty * unitPrice
                : null;

    return { id, title, qty, unitPrice, lineTotal, raw: row };
}

function sumTotals(lines: NormalizedLine[]): number {
    return lines.reduce((acc, l) => acc + (typeof l.lineTotal === "number" ? l.lineTotal : 0), 0);
}

function Row({
    left,
    right,
}: {
    left: NormalizedLine | null;
    right: NormalizedLine | null;
}) {
    const qtyDiff =
        left?.qty !== null && right?.qty !== null && left?.qty !== undefined && right?.qty !== undefined
            ? left.qty !== right.qty
            : false;

    const totalDiff =
        left?.lineTotal !== null &&
            right?.lineTotal !== null &&
            left?.lineTotal !== undefined &&
            right?.lineTotal !== undefined
            ? Math.abs(left.lineTotal - right.lineTotal) > 0.01
            : false;

    const hasDiff = qtyDiff || totalDiff;

    return (
        <div className="grid gap-3 rounded-xl border p-3 lg:grid-cols-2">
            <div className="min-w-0">
                <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{left?.title ?? "—"}</div>
                        <div className="mt-0.5 text-xs text-muted-foreground">
                            Qty: {left?.qty ?? "—"} · Unit: {money(left?.unitPrice ?? null)} · Total: {money(left?.lineTotal ?? null)}
                        </div>
                    </div>
                    <Badge variant="outline" className="shrink-0 rounded-xl">
                        Extracted
                    </Badge>
                </div>
            </div>

            <div className="min-w-0">
                <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{right?.title ?? "—"}</div>
                        <div className="mt-0.5 text-xs text-muted-foreground">
                            Qty: {right?.qty ?? "—"} · Unit: {money(right?.unitPrice ?? null)} · Total: {money(right?.lineTotal ?? null)}
                        </div>
                    </div>
                    <Badge variant={hasDiff ? "secondary" : "outline"} className="shrink-0 rounded-xl">
                        PO
                    </Badge>
                </div>
            </div>

            {hasDiff ? (
                <div className="lg:col-span-2">
                    <Separator className="my-2" />
                    <div className="flex flex-wrap gap-2 text-xs">
                        {qtyDiff ? <Badge variant="secondary">Qty mismatch</Badge> : null}
                        {totalDiff ? <Badge variant="secondary">Total mismatch</Badge> : null}
                    </div>
                </div>
            ) : null}
        </div>
    );
}

export function LineItemsCompare({
    ingestedInvoiceId,
    poOrderItemIds,
}: {
    ingestedInvoiceId: string | null;
    poOrderItemIds: string[];
}) {
    const invoiceItems = useIngestedInvoiceItems(ingestedInvoiceId);
    const orderItems = useOrderItems(poOrderItemIds);

    const left = React.useMemo(
        () => invoiceItems.items.map(normalizeInvoiceItem),
        [invoiceItems.items]
    );

    const right = React.useMemo(
        () => orderItems.items.map(normalizeOrderItem),
        [orderItems.items]
    );

    const leftTotal = React.useMemo(() => sumTotals(left), [left]);
    const rightTotal = React.useMemo(() => sumTotals(right), [right]);

    const totalMismatch = React.useMemo(() => Math.abs(leftTotal - rightTotal) > 0.01, [leftTotal, rightTotal]);

    // Pair by index for now (clear + predictable). Later we can add manual matching.
    const maxLen = Math.max(left.length, right.length);
    const pairs = React.useMemo(() => {
        const out: Array<{ left: NormalizedLine | null; right: NormalizedLine | null }> = [];
        for (let i = 0; i < maxLen; i++) {
            out.push({ left: left[i] ?? null, right: right[i] ?? null });
        }
        return out;
    }, [left, right, maxLen]);

    const loading = invoiceItems.loading || orderItems.loading;

    return (
        <Card className="rounded-2xl p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                    <div className="text-sm font-semibold">Line items comparison</div>
                    <div className="text-xs text-muted-foreground">
                        Extracted invoice items vs PO order items (paired by row order).
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="rounded-xl">
                        Invoice: {left.length}
                    </Badge>
                    <Badge variant="outline" className="rounded-xl">
                        PO: {right.length}
                    </Badge>
                    <Badge variant={totalMismatch ? "secondary" : "outline"} className="rounded-xl">
                        Totals: {money(leftTotal)} vs {money(rightTotal)}
                    </Badge>
                </div>
            </div>

            <Separator className="my-4" />

            {invoiceItems.error ? (
                <div className="text-sm text-destructive">Invoice items error: {invoiceItems.error}</div>
            ) : null}
            {orderItems.error ? (
                <div className="text-sm text-destructive">PO items error: {orderItems.error}</div>
            ) : null}

            {loading ? (
                <div className="space-y-3">
                    <Skeleton className="h-20 w-full rounded-2xl" />
                    <Skeleton className="h-20 w-full rounded-2xl" />
                    <Skeleton className="h-20 w-full rounded-2xl" />
                </div>
            ) : pairs.length === 0 ? (
                <div className="text-sm text-muted-foreground">No line items found.</div>
            ) : (
                <div className="space-y-3">
                    {pairs.map((p, idx) => (
                        <Row key={idx} left={p.left} right={p.right} />
                    ))}
                </div>
            )}
        </Card>
    );
}
