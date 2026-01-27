"use client";

import * as React from "react";
import { PanelLeft, Search } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

import type { UploadedInvoice } from "./types";

const STATUS_OPTIONS = [
    "all",
    "needs_review",
    "no_match",
    "matched",
    "processing",
    "reviewed",
    "failed",
] as const;

type StatusFilter = (typeof STATUS_OPTIONS)[number];

type BadgeVariant = "default" | "secondary" | "destructive";

function badgeVariantForStatus(status: UploadedInvoice["status"]): BadgeVariant {
    if (status === "needs_review") return "secondary";
    if (status === "failed" || status === "no_match") return "destructive";
    return "default";
}

function prettyStatus(status: UploadedInvoice["status"]) {
    switch (status) {
        case "needs_review":
            return "Needs review";
        case "processing":
            return "Processing";
        case "reviewed":
            return "Reviewed";
        case "failed":
            return "Failed";
        case "no_match":
            return "No match";
        case "matched":
            return "Matched";
        default:
            return String(status);
    }
}

function shortName(name?: string) {
    if (!name) return "—";
    const n = name.trim();
    if (n.length <= 34) return n;
    return `${n.slice(0, 18)}…${n.slice(-12)}`;
}

export function InvoiceDrawer({
    invoices = [],
    selectedId,
    onSelect,
}: {
    invoices?: UploadedInvoice[];
    selectedId?: string;
    onSelect: (id: string) => void;
}) {
    const [search, setSearch] = React.useState("");
    const [status, setStatus] = React.useState<StatusFilter>("all");

    const handleStatusChange = (value: string) => {
        if ((STATUS_OPTIONS as readonly string[]).includes(value)) {
            setStatus(value as StatusFilter);
        }
    };

    const filtered = React.useMemo(() => {
        const q = search.trim().toLowerCase();
        return invoices
            .filter((inv) => (status === "all" ? true : inv.status === status))
            .filter((inv) => {
                if (!q) return true;
                const hay = [
                    inv.vendor,
                    inv.invoiceNumber,
                    inv.poNumber,
                    inv.invoiceDate,
                    inv.dueDate,
                    inv.postingDate,
                    inv.fileName,
                    inv.uploadedAt,
                    inv.status,
                ]
                    .filter(Boolean)
                    .join(" ")
                    .toLowerCase();
                return hay.includes(q);
            });
    }, [invoices, search, status]);

    return (
        <Sheet>
            <SheetTrigger asChild>
                <Button variant="outline" className="rounded-xl">
                    <PanelLeft className="mr-2 h-4 w-4" />
                    Invoices
                    <Badge variant="secondary" className="ml-2 rounded-full">
                        {invoices.length}
                    </Badge>
                </Button>
            </SheetTrigger>

            <SheetContent
                side="left"
                className="p-0 w-screen max-w-none sm:w-[520px] md:w-[560px] h-screen max-h-screen overflow-hidden"
            >
                <div className="flex h-full flex-col">
                    {/* Header */}
                    <div className="border-b bg-background">
                        <div className="px-3 py-4">
                            {/* Title row: keep space for Sheet close button */}
                            <div className="flex items-center gap-2 pr-12">
                                <SheetTitle className="text-sm font-medium">
                                    Uploaded invoices
                                </SheetTitle>
                                <Badge variant="secondary" className="rounded-full">
                                    {invoices.length}
                                </Badge>
                            </div>

                            <div className="mt-3 space-y-2">
                                <div className="relative w-full">
                                    <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                                    <Input
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
                                        placeholder="Search vendor, PO, invoice, filename..."
                                        className="pl-8 rounded-xl w-full"
                                    />
                                </div>

                                <Select value={status} onValueChange={handleStatusChange}>
                                    <SelectTrigger className="rounded-xl h-9 w-full">
                                        <SelectValue placeholder="Status" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">All</SelectItem>
                                        <SelectItem value="needs_review">Needs review</SelectItem>
                                        <SelectItem value="no_match">No match</SelectItem>
                                        <SelectItem value="matched">Matched</SelectItem>
                                        <SelectItem value="processing">Processing</SelectItem>
                                        <SelectItem value="reviewed">Reviewed</SelectItem>
                                        <SelectItem value="failed">Failed</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                    </div>

                    {/* List (scrollable) */}
                    <ScrollArea className="flex-1 min-h-0">
                        <div className="p-3 space-y-2">
                            {filtered.map((inv) => {
                                const active = inv.id === selectedId;

                                const vendorTitle = inv.vendor?.trim()
                                    ? inv.vendor.trim()
                                    : "Unknown vendor";

                                const poText = inv.poNumber?.trim()
                                    ? `PO #${inv.poNumber.trim()}`
                                    : "PO —";

                                const invoiceText = inv.invoiceNumber?.trim()
                                    ? `Invoice #${inv.invoiceNumber.trim()}`
                                    : "Invoice —";

                                return (
                                    <button
                                        key={inv.id}
                                        type="button"
                                        onClick={() => onSelect(inv.id)}
                                        className={[
                                            "w-full rounded-2xl border p-3 text-left transition",
                                            "hover:bg-muted/40",
                                            active ? "border-primary/40 bg-primary/5" : "",
                                        ].join(" ")}
                                    >
                                        {/* Row 1: Vendor + status */}
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0 flex-1">
                                                <div className="truncate text-sm font-semibold">
                                                    {vendorTitle}
                                                </div>
                                            </div>

                                            <Badge
                                                variant={badgeVariantForStatus(inv.status)}
                                                className="rounded-full shrink-0 max-w-[140px] truncate"
                                                title={prettyStatus(inv.status)}
                                            >
                                                {prettyStatus(inv.status)}
                                            </Badge>
                                        </div>

                                        {/* Row 2: Subtitle (PO + Invoice) */}
                                        <div className="mt-1 min-w-0 truncate text-[11px] leading-4 text-muted-foreground">
                                            {poText} • {invoiceText}
                                        </div>

                                        {/* Row 3: filename tiny + uploadedAt */}
                                        <div className="mt-2 flex items-center justify-between gap-3">
                                            <div
                                                className="min-w-0 truncate text-[10px] leading-4 text-muted-foreground/80"
                                                title={inv.fileName ?? ""}
                                            >
                                                {shortName(inv.fileName)}
                                            </div>

                                            <div className="shrink-0 text-[10px] leading-4 text-muted-foreground/80">
                                                {inv.uploadedAt}
                                            </div>
                                        </div>
                                    </button>
                                );
                            })}

                            {filtered.length === 0 ? (
                                <div className="rounded-2xl border p-3 text-sm text-muted-foreground">
                                    No invoices found.
                                </div>
                            ) : null}
                        </div>
                    </ScrollArea>
                </div>
            </SheetContent>
        </Sheet>
    );
}
