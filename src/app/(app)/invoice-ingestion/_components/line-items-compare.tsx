"use client";

import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";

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
    if (typeof v !== "number" || Number.isNaN(v)) return "???";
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
    item,
}: {
    item: NormalizedLine;
}) {
    return (
        <div className="rounded-xl border p-3">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{item.title || "???"}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                        Qty: {item.qty ?? "???"} ?? Unit: {money(item.unitPrice ?? null)}
                    </div>
                </div>
                <div className="shrink-0 text-right">
                    <div className="text-sm font-bold">{money(item.lineTotal ?? null)}</div>
                    <Badge variant="outline" className="mt-1 rounded-xl">
                        PO
                    </Badge>
                </div>
            </div>
        </div>
    );
}

export function LineItemsCompare({
    poOrderItemIds,
}: {
    poOrderItemIds: string[];
}) {
    const orderItems = useOrderItems(poOrderItemIds);

    const items = React.useMemo(
        () => orderItems.items.map(normalizeOrderItem),
        [orderItems.items]
    );

    const total = React.useMemo(() => sumTotals(items), [items]);
    const loading = orderItems.loading;

    return (
        <Card className="rounded-2xl p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                    <div className="text-sm font-semibold">PO line items</div>
                    <div className="text-xs text-muted-foreground">
                        Order items from the matched PO.
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="rounded-xl">
                        Items: {items.length}
                    </Badge>
                    <Badge variant="outline" className="rounded-xl">
                        Total: {money(total)}
                    </Badge>
                </div>
            </div>

            <Separator className="my-4" />

            {orderItems.error ? (
                <div className="text-sm text-destructive">PO items error: {orderItems.error}</div>
            ) : null}

            {loading ? (
                <div className="space-y-3">
                    <Skeleton className="h-20 w-full rounded-2xl" />
                    <Skeleton className="h-20 w-full rounded-2xl" />
                    <Skeleton className="h-20 w-full rounded-2xl" />
                </div>
            ) : items.length == 0 ? (
                <div className="text-sm text-muted-foreground">No line items found.</div>
            ) : (
                <div className="space-y-3">
                    {items.map((item, idx) => (
                        <Row key={item.id || `${item.title}-${idx}`} item={item} />
                    ))}
                </div>
            )}
        </Card>
    );
}
