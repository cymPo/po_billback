"use client";

import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";

// Minimal types. Replace with your Supabase types.
export type InvoiceHeader = {
    vendor: string;
    invoiceNumber: string;
    invoiceDate: string; // YYYY-MM-DD
    total: number;
    currency: string;
    propertyName?: string;
};

export type POLite = {
    poNumber: string;
    vendor?: string;
    poDate?: string;
    total?: number;
};

export type InvoiceLine = {
    id: string;
    description: string;
    qty: number;
    unitPrice: number;
    lineTotal: number;
    // minimal: if you already have a matched PO/order item id/name from Supabase
    matchedLabel?: string;
};

function money(amount: number, currency: string) {
    try {
        return new Intl.NumberFormat(undefined, {
            style: "currency",
            currency,
            maximumFractionDigits: 2,
        }).format(amount);
    } catch {
        return `${currency} ${Number(amount || 0).toFixed(2)}`;
    }
}

function round2(n: number) {
    return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

function computeLineTotal(qty: number, unitPrice: number) {
    return round2((Number.isFinite(qty) ? qty : 0) * (Number.isFinite(unitPrice) ? unitPrice : 0));
}

export default function ReviewStepMinimal({
    onBack,
    header,

    po,
    lines = [],
    pdfUrl = "/placeholder-invoice.pdf",
    onHeaderChange,
    onLinesChange,
}: {
    onBack: () => void;
    header?: InvoiceHeader;
    po: POLite | null;
    lines: InvoiceLine[];
    pdfUrl: string;
    onHeaderChange?: (next: InvoiceHeader) => void;
    onLinesChange?: (next: InvoiceLine[]) => void;
}) {
    const EMPTY_HEADER: InvoiceHeader = {
        vendor: "",
        invoiceNumber: "",
        invoiceDate: "",
        total: 0,
        currency: "USD",
        propertyName: "",
    };

    const [localHeader, setLocalHeader] = React.useState<InvoiceHeader>(
        header ?? EMPTY_HEADER
    );
    const [localLines, setLocalLines] = React.useState<InvoiceLine[]>(Array.isArray(lines) ? lines : []);

    React.useEffect(() => setLocalHeader(header ?? EMPTY_HEADER), [header]);
    React.useEffect(() => setLocalLines(Array.isArray(lines) ? lines : []), [lines]);

    const lineSum = React.useMemo(() => {
        return round2(localLines.reduce((acc, l) => acc + (Number.isFinite(l.lineTotal) ? l.lineTotal : 0), 0));
    }, [localLines]);

    const invoiceTotalMismatch = React.useMemo(() => {
        return Math.abs(round2(localHeader.total) - lineSum) > 0.01;
    }, [localHeader.total, lineSum]);

    const poTotalMismatch = React.useMemo(() => {
        if (!po || typeof po.total !== "number") return false;
        return Math.abs(round2(po.total) - round2(localHeader.total)) > 0.01;
    }, [po, localHeader.total]);

    const updateHeader = <K extends keyof InvoiceHeader>(
        key: K,
        value: InvoiceHeader[K]
    ) => {
        const next = { ...localHeader, [key]: value };
        setLocalHeader(next);
        onHeaderChange?.(next);
    };

    const updateLine = (id: string, patch: Partial<Pick<InvoiceLine, "description" | "qty" | "unitPrice">>) => {
        const next = localLines.map((l) => {
            if (l.id !== id) return l;
            const qty = patch.qty ?? l.qty;
            const unitPrice = patch.unitPrice ?? l.unitPrice;
            return {
                ...l,
                ...patch,
                qty: Number(qty) || 0,
                unitPrice: Number(unitPrice) || 0,
                lineTotal: computeLineTotal(Number(qty) || 0, Number(unitPrice) || 0),
            };
        });
        setLocalLines(next);
        onLinesChange?.(next);
    };

    return (
        <div className="grid gap-4 lg:grid-cols-2">
            {/* LEFT: header + PO + line items */}
            <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-medium">Step 2 — Review</div>
                    <Button variant="outline" className="rounded-xl" onClick={onBack}>
                        Back
                    </Button>
                </div>

                <Card className="rounded-2xl">
                    <CardHeader className="space-y-1">
                        <CardTitle className="text-base">Header</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1">
                                <div className="text-xs text-muted-foreground">Vendor</div>
                                <Input
                                    className="rounded-xl"
                                    value={localHeader.vendor}
                                    onChange={(e) => updateHeader("vendor", e.target.value)}
                                />
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs text-muted-foreground">Invoice #</div>
                                <Input
                                    className="rounded-xl"
                                    value={localHeader.invoiceNumber}
                                    onChange={(e) => updateHeader("invoiceNumber", e.target.value)}
                                />
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs text-muted-foreground">Invoice date</div>
                                <Input
                                    className="rounded-xl"
                                    type="date"
                                    value={localHeader.invoiceDate}
                                    onChange={(e) => updateHeader("invoiceDate", e.target.value)}
                                />
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs text-muted-foreground">Property</div>
                                <Input
                                    className="rounded-xl"
                                    value={localHeader.propertyName ?? ""}
                                    onChange={(e) => updateHeader("propertyName", e.target.value)}
                                />
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs text-muted-foreground">Invoice total</div>
                                <Input
                                    className="rounded-xl"
                                    inputMode="decimal"
                                    value={String(localHeader.total)}
                                    onChange={(e) => updateHeader("total", Number(e.target.value || 0))}
                                />
                            </div>
                            <div className="space-y-1">
                                <div className="text-xs text-muted-foreground">Sum of lines</div>
                                <div className="flex items-center justify-between rounded-xl border px-3 py-2">
                                    <div className="text-sm font-medium">{money(lineSum, localHeader.currency)}</div>
                                    {invoiceTotalMismatch ? (
                                        <Badge variant="destructive" className="rounded-full">
                                            Mismatch
                                        </Badge>
                                    ) : (
                                        <Badge variant="secondary" className="rounded-full">
                                            OK
                                        </Badge>
                                    )}
                                </div>
                            </div>
                        </div>

                        {po ? (
                            <>
                                <Separator />
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <div className="text-sm font-medium">PO details</div>
                                        {poTotalMismatch ? (
                                            <Badge variant="destructive" className="rounded-full">
                                                Total mismatch
                                            </Badge>
                                        ) : (
                                            <Badge variant="secondary" className="rounded-full">
                                                OK
                                            </Badge>
                                        )}
                                    </div>
                                    <div className="grid gap-2 sm:grid-cols-2 text-sm">
                                        <div className="flex items-center justify-between rounded-xl border px-3 py-2">
                                            <div className="text-muted-foreground">PO #</div>
                                            <div className="font-medium">{po.poNumber || "—"}</div>
                                        </div>
                                        <div className="flex items-center justify-between rounded-xl border px-3 py-2">
                                            <div className="text-muted-foreground">PO total</div>
                                            <div className="font-medium">
                                                {typeof po.total === "number" ? money(po.total, localHeader.currency) : "—"}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </>
                        ) : null}
                    </CardContent>
                </Card>

                <Card className="rounded-2xl">
                    <CardHeader className="space-y-1">
                        <CardTitle className="text-base">Line items</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="rounded-2xl border">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-[46%]">Description</TableHead>
                                        <TableHead className="w-[12%]">Qty</TableHead>
                                        <TableHead className="w-[14%]">Unit price</TableHead>
                                        <TableHead className="w-[14%]">Line total</TableHead>
                                        <TableHead className="w-[14%]">PO match</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {localLines.map((l) => (
                                        <TableRow key={l.id} className="align-top">
                                            <TableCell>
                                                <Input
                                                    className="rounded-xl"
                                                    value={l.description}
                                                    onChange={(e) => updateLine(l.id, { description: e.target.value })}
                                                />
                                            </TableCell>
                                            <TableCell>
                                                <Input
                                                    className="rounded-xl"
                                                    inputMode="decimal"
                                                    value={String(l.qty)}
                                                    onChange={(e) => updateLine(l.id, { qty: Number(e.target.value || 0) })}
                                                />
                                            </TableCell>
                                            <TableCell>
                                                <Input
                                                    className="rounded-xl"
                                                    inputMode="decimal"
                                                    value={String(l.unitPrice)}
                                                    onChange={(e) => updateLine(l.id, { unitPrice: Number(e.target.value || 0) })}
                                                />
                                            </TableCell>
                                            <TableCell className="text-sm font-medium">
                                                {money(l.lineTotal, localHeader.currency)}
                                            </TableCell>
                                            <TableCell className="text-sm">
                                                {l.matchedLabel ? (
                                                    <div className="truncate" title={l.matchedLabel}>
                                                        {l.matchedLabel}
                                                    </div>
                                                ) : (
                                                    <span className="text-muted-foreground">—</span>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    ))}

                                    {localLines.length === 0 ? (
                                        <TableRow>
                                            <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                                                No lines.
                                            </TableCell>
                                        </TableRow>
                                    ) : null}
                                </TableBody>
                            </Table>
                        </div>

                        <div className="mt-3 text-xs text-muted-foreground">
                            Goal: ensure invoice header totals and PO totals match, then update any incorrect line values.
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* RIGHT: PDF */}
            <div>
                <Card className="rounded-2xl">
                    <CardHeader className="space-y-1">
                        <CardTitle className="text-base">Invoice PDF</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        <div className="rounded-2xl border overflow-hidden">
                            <iframe title="Invoice PDF" src={pdfUrl} className="h-[calc(100vh-220px)] w-full" />
                        </div>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
