"use client";

import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";

import { useGlAccounts } from "../_hooks/gl-accounts";
import { useIngestedInvoiceItems } from "../_hooks/ingested-invoice-items";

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
    invoicePrice: number | null;
    glCode: string;
    include: boolean;
    poUnitPrice: number | null;
    lineTotal: number | null;
};

function normalizeOrderItem(row: Record<string, unknown>): NormalizedLine {
    const id = s(row.unique_id) || s(row.id) || "";

    const title =
        bestString(row, ["name", "description", "title", "product_name", "sku"]) ||
        "(No description)";

    const qty = bestNumber(row, ["quantity", "qty"]);
    const invoicePrice = bestNumber(row, ["unit_price", "invoice_unit_price"]);
    const glCode = bestString(row, ["gl_code", "gl", "gl_code_id", "gl_account", "glCode"]);
    const include = Boolean(row.include ?? true);
    const poUnitPrice = bestNumber(row, ["po_unit_price", "final_price", "price"]);

    const directTotal = bestNumber(row, ["final_total", "line_total", "total", "amount"]);
    const lineTotal =
        directTotal !== null
            ? directTotal
            : qty !== null && invoicePrice !== null
                ? qty * invoicePrice
                : null;

    return {
        id,
        title,
        qty,
        invoicePrice,
        glCode,
        include,
        poUnitPrice,
        lineTotal,
    };
}

function sumTotals(lines: NormalizedLine[]): number {
    return lines.reduce((acc, l) => acc + (typeof l.lineTotal === "number" ? l.lineTotal : 0), 0);
}

type GlAccount = { code: string; name: string };

type GlSelectProps = {
    value: string;
    options: GlAccount[];
    loading: boolean;
    onChange: (next: string) => void;
};

function GlSelect({ value, options, loading, onChange }: GlSelectProps) {
    const [open, setOpen] = React.useState(false);
    const [query, setQuery] = React.useState("");
    const deferredQuery = React.useDeferredValue(query);
    const [visibleCount, setVisibleCount] = React.useState(100);
    const searchRef = React.useRef<HTMLInputElement | null>(null);

    const filteredOptions = React.useMemo(() => {
        const term = deferredQuery.trim().toLowerCase();
        if (!term) return options;
        return options.filter((gl) => {
            const haystack = `${gl.code} ${gl.name}`.toLowerCase();
            return haystack.includes(term);
        });
    }, [deferredQuery, options]);

    const visibleOptions = React.useMemo(
        () => filteredOptions.slice(0, visibleCount),
        [filteredOptions, visibleCount]
    );

    React.useEffect(() => {
        setVisibleCount(100);
    }, [deferredQuery, open]);

    React.useEffect(() => {
        if (!open) return;
        const id = requestAnimationFrame(() => {
            searchRef.current?.focus();
        });
        return () => cancelAnimationFrame(id);
    }, [open]);

    React.useLayoutEffect(() => {
        if (!open) return;
        const active = document.activeElement;
        if (active !== searchRef.current) {
            searchRef.current?.focus({ preventScroll: true });
        }
    }, [open, query]);

    return (
        <Select
            value={value || undefined}
            open={open}
            onOpenChange={(nextOpen) => {
                setOpen(nextOpen);
                if (!nextOpen) {
                    setQuery("");
                }
            }}
            onValueChange={(next) => onChange(next === "__none__" ? "" : next)}
        >
            <SelectTrigger className="h-8 w-full" size="sm">
                <SelectValue placeholder={loading ? "Loading GL..." : "Select GL"} />
            </SelectTrigger>
            <SelectContent
                position="popper"
                sideOffset={4}
                align="start"
                className="w-[400px] h-[400px] max-h-[400px]"
                onScroll={(event) => {
                    const el = event.currentTarget;
                    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 24) {
                        setVisibleCount((prev) => Math.min(prev + 100, filteredOptions.length));
                    }
                }}
            >
                <div className="sticky top-0 z-10 bg-popover px-2 py-2">
                    <div className="relative">
                    <input
                        ref={searchRef}
                        value={query}
                        placeholder="Search GL..."
                        aria-label="Search GL accounts"
                        onChange={(event) => setQuery(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key !== "Escape" && event.key !== "Tab") {
                                event.stopPropagation();
                            }
                        }}
                        onKeyUp={(event) => {
                            if (event.key !== "Escape" && event.key !== "Tab") {
                                event.stopPropagation();
                            }
                        }}
                        onKeyPress={(event) => {
                            if (event.key !== "Escape" && event.key !== "Tab") {
                                event.stopPropagation();
                            }
                        }}
                        onKeyDownCapture={(event) => {
                            if (event.key !== "Escape" && event.key !== "Tab") {
                                event.stopPropagation();
                            }
                        }}
                        onKeyUpCapture={(event) => {
                            if (event.key !== "Escape" && event.key !== "Tab") {
                                event.stopPropagation();
                            }
                        }}
                        className="border-input focus-visible:ring-ring/50 h-8 w-full rounded-md border bg-transparent px-2 text-sm outline-none focus-visible:ring-[3px]"
                    />
                    {query ? (
                        <button
                            type="button"
                            aria-label="Clear search"
                            className="text-muted-foreground hover:text-foreground absolute right-1 top-1/2 -translate-y-1/2 rounded p-1 text-xs"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => {
                                setQuery("");
                                searchRef.current?.focus();
                            }}
                        >
                            ×
                        </button>
                    ) : null}
                    </div>
                </div>
                {loading ? (
                    <SelectItem value="__loading__" disabled>
                        Loading GL accounts...
                    </SelectItem>
                ) : (
                    <>
                        <SelectItem value="__none__">None</SelectItem>
                        {filteredOptions.length === 0 ? (
                            <SelectItem value="__no_results__" disabled>
                                No matches found
                            </SelectItem>
                        ) : (
                            visibleOptions.map((gl) => (
                                <SelectItem key={gl.code} value={gl.code}>
                                    {gl.code} - {gl.name}
                                </SelectItem>
                            ))
                        )}
                    </>
                )}
            </SelectContent>
        </Select>
    );
}

export function LineItemsCompare({
    ingestedInvoiceId,
    stackGlInRow,
}: {
    ingestedInvoiceId: string | null | undefined;
    stackGlInRow?: boolean;
}) {
    const invoiceItems = useIngestedInvoiceItems(ingestedInvoiceId);
    const glAccounts = useGlAccounts();
    const stackGl = Boolean(stackGlInRow);

    const items = React.useMemo(
        () => invoiceItems.items.map((row) => normalizeOrderItem(row)),
        [invoiceItems.items]
    );

    const total = React.useMemo(() => sumTotals(items), [items]);
    const loading = invoiceItems.loading;
    const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
    const [glEdits, setGlEdits] = React.useState<Record<string, string>>({});

    React.useEffect(() => {
        setSelectedIds(
            new Set(
                items
                    .map((item, idx) => ({ id: item.id || `row-${idx}`, include: item.include }))
                    .filter((row) => row.include)
                    .map((row) => row.id)
            )
        );
        setGlEdits(
            items.reduce<Record<string, string>>((acc, item, idx) => {
                const rowId = item.id || `row-${idx}`;
                acc[rowId] = item.glCode ?? "";
                return acc;
            }, {})
        );
    }, [items]);

    const toggleRow = React.useCallback(
        (rowId: string, next: boolean) => {
            setSelectedIds((prev) => {
                const nextSet = new Set(prev);
                if (next) {
                    nextSet.add(rowId);
                } else {
                    nextSet.delete(rowId);
                }
                return nextSet;
            });
            void invoiceItems.updateItem(rowId, { include: next });
        },
        [invoiceItems]
    );

    const updateGlCode = React.useCallback(
        (rowId: string, value: string) => {
            setGlEdits((prev) => ({ ...prev, [rowId]: value }));
            void invoiceItems.updateItem(rowId, { gl_code: value || null });
        },
        [invoiceItems]
    );

    return (
        <Card className="rounded-2xl p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                    <div className="text-sm font-semibold">Invoice line items</div>
                    <div className="text-xs text-muted-foreground">
                        Extracted items with GL coding for review.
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

            {invoiceItems.error ? (
                <div className="text-sm text-destructive">Items error: {invoiceItems.error}</div>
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
                    <div
                        className={`hidden items-center gap-2 px-3 text-xs text-muted-foreground lg:grid ${
                            stackGl
                                ? "grid-cols-[24px_minmax(160px,1fr)_80px_110px_120px]"
                                : "grid-cols-[24px_minmax(160px,1fr)_80px_110px_120px_200px]"
                        }`}
                    >
                        <div />
                        <div>Name/Description</div>
                        <div>Qty</div>
                        <div>PO Price</div>
                        <div>Invoice Price</div>
                        {!stackGl ? <div>GL Code</div> : null}
                    </div>
                    {items.map((item, idx) => {
                        const rowId = item.id || `row-${idx}`;
                        return (
                            <div key={rowId} className="rounded-xl border px-3 py-2">
                                <div className="flex items-start gap-2 lg:hidden">
                                    <div className="pt-0.5">
                                        <input
                                            type="checkbox"
                                            className="h-4 w-4"
                                            checked={selectedIds.has(rowId)}
                                            onChange={(event) =>
                                                toggleRow(rowId, event.target.checked)
                                            }
                                            aria-label="Select line item"
                                        />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="text-sm font-medium">
                                            {item.title || "???"}
                                        </div>
                                    </div>
                                </div>
                                <div className="mt-2 grid grid-cols-2 gap-2 text-xs lg:hidden">
                                    <div>
                                        <div className="text-muted-foreground">Qty</div>
                                        <div className="text-sm tabular-nums">
                                            {item.qty ?? "???"}
                                        </div>
                                    </div>
                                    <div>
                                        <div className="text-muted-foreground">PO Price</div>
                                        <div className="text-sm tabular-nums">
                                            {money(item.poUnitPrice ?? null)}
                                        </div>
                                    </div>
                                    <div>
                                        <div className="text-muted-foreground">Invoice Price</div>
                                        <div className="text-sm tabular-nums">
                                            {item.invoicePrice !== null
                                                ? money(item.invoicePrice)
                                                : "-"}
                                        </div>
                                    </div>
                                    <div>
                                        <div className="text-muted-foreground">GL Code</div>
                                        <GlSelect
                                            value={glEdits[rowId] ?? ""}
                                            options={glAccounts.items}
                                            loading={glAccounts.loading}
                                            onChange={(next) => updateGlCode(rowId, next)}
                                        />
                                    </div>
                                </div>
                                <div className="hidden lg:grid lg:gap-2">
                                    <div
                                        className={`grid items-center gap-2 ${
                                            stackGl
                                                ? "grid-cols-[24px_minmax(160px,1fr)_80px_110px_120px]"
                                                : "grid-cols-[24px_minmax(160px,1fr)_80px_110px_120px_200px]"
                                        }`}
                                    >
                                        <div className="flex items-center justify-center">
                                            <input
                                                type="checkbox"
                                                className="h-4 w-4"
                                                checked={selectedIds.has(rowId)}
                                                onChange={(event) =>
                                                    toggleRow(rowId, event.target.checked)
                                                }
                                                aria-label="Select line item"
                                            />
                                        </div>
                                        <div className="min-w-0">
                                            <div className="truncate text-sm font-medium">
                                                {item.title || "???"}
                                            </div>
                                        </div>
                                        <div className="text-sm tabular-nums">
                                            {item.qty ?? "???"}
                                        </div>
                                        <div className="text-sm tabular-nums">
                                            {money(item.poUnitPrice ?? null)}
                                        </div>
                                        <div className="text-sm tabular-nums">
                                            {item.invoicePrice !== null
                                                ? money(item.invoicePrice)
                                                : "-"}
                                        </div>
                                        {!stackGl ? (
                                            <div className="text-sm">
                                                <GlSelect
                                                    value={glEdits[rowId] ?? ""}
                                                    options={glAccounts.items}
                                                    loading={glAccounts.loading}
                                                    onChange={(next) => updateGlCode(rowId, next)}
                                                />
                                            </div>
                                        ) : null}
                                    </div>
                                    {stackGl ? (
                                        <div className="grid grid-cols-[24px_minmax(160px,1fr)] items-center gap-2">
                                            <div />
                                            <div className="flex items-center gap-2">
                                                <div className="text-xs text-muted-foreground">
                                                    GL Code
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <GlSelect
                                                        value={glEdits[rowId] ?? ""}
                                                        options={glAccounts.items}
                                                        loading={glAccounts.loading}
                                                        onChange={(next) => updateGlCode(rowId, next)}
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    ) : null}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </Card>
    );
}
