// review-step.data.tsx
import * as React from "react";
import { Badge } from "@/components/ui/badge";

export type Confidence = "high" | "medium" | "low";

export type InvoiceListItem = {
    id: string;
    label: string;
    status: "needs_review" | "processing" | "reviewed" | "failed";
    uploadedAt: string;
};

export type InvoiceHeader = {
    vendorName: string;
    invoiceNumber: string;
    invoiceDate: string; // YYYY-MM-DD
    total: number;
    currency: string;
    propertyName: string;
};

export type POMatchSummary = {
    poNumber: string;
    poVendor?: string;
    poDate?: string;
    poTotal?: number;
    matchConfidence: Confidence;
};

export type ExtractedLine = {
    id: string;
    description: string;
    qty: number;
    unitPrice: number;
    lineTotal: number;
    confidence: Confidence;
};

export type MatchedOrderItem = {
    lineId: string;
    source: "PO" | "Baseline" | "Catalog" | "None";
    title: string;
    sku?: string;
    confidence: Confidence;
    variancePct?: number;
};

export type Discrepancy = {
    key:
    | "duplicate"
    | "total_mismatch"
    | "unmatched"
    | "high_variance"
    | "low_confidence";
    label: string;
    severity: "block" | "warn";
    detail?: string;
};

export function fmtMoney(amount: number, currency: string) {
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

export function confidenceBadge(conf: Confidence) {
    const base = "rounded-full";
    if (conf === "high") return <Badge className={base}>High</Badge>;
    if (conf === "medium")
        return (
            <Badge variant="secondary" className={base}>
                Medium
            </Badge>
        );
    return (
        <Badge variant="destructive" className={base}>
            Low
        </Badge>
    );
}

// --- Demo list (replace with Step 1 output)
export const DEMO_INVOICES: InvoiceListItem[] = [
    {
        id: "inv_1",
        label: "Home Depot • HD-INV-10422 • 2026-01-20",
        status: "needs_review",
        uploadedAt: "2026-01-20 09:14",
    },
    {
        id: "inv_2",
        label: "Amazon • AMZ-88312 • 2026-01-18",
        status: "needs_review",
        uploadedAt: "2026-01-18 14:02",
    },
    {
        id: "inv_3",
        label: "Grainger • GR-55401 • 2026-01-10",
        status: "reviewed",
        uploadedAt: "2026-01-10 11:37",
    },
];

export const DEMO_BY_ID: Record<
    string,
    {
        header: InvoiceHeader;
        po: POMatchSummary;
        pdfUrl: string;
        lines: ExtractedLine[];
        matches: Record<string, MatchedOrderItem>;
    }
> = {
    inv_1: {
        header: {
            vendorName: "Home Depot",
            invoiceNumber: "HD-INV-10422",
            invoiceDate: "2026-01-20",
            total: 1249.55,
            currency: "USD",
            propertyName: "Cypress Grove Apartments",
        },
        po: {
            poNumber: "PO-220184",
            poVendor: "Home Depot",
            poDate: "2026-01-19",
            poTotal: 1262.1,
            matchConfidence: "high",
        },
        pdfUrl: "/placeholder-invoice.pdf",
        lines: [
            {
                id: "l1",
                description: "Interior Paint - Eggshell 5 gal",
                qty: 2,
                unitPrice: 189.99,
                lineTotal: 379.98,
                confidence: "high",
            },
            {
                id: "l2",
                description: "Painter's Tape 1.88 in x 60 yd",
                qty: 12,
                unitPrice: 6.49,
                lineTotal: 77.88,
                confidence: "medium",
            },
            {
                id: "l3",
                description: "Drop Cloth - 9x12",
                qty: 6,
                unitPrice: 11.99,
                lineTotal: 71.94,
                confidence: "low",
            },
            {
                id: "l4",
                description: "Drywall Patch Compound 3.5 qt",
                qty: 8,
                unitPrice: 14.97,
                lineTotal: 119.76,
                confidence: "high",
            },
        ],
        matches: {
            l1: {
                lineId: "l1",
                source: "Baseline",
                title: "Paint Only / Interior Paint",
                sku: "HD-PAINT-5G-EGGS",
                confidence: "high",
                variancePct: 0,
            },
            l2: {
                lineId: "l2",
                source: "Catalog",
                title: "Tape — 1.88in 60yd (3M)",
                sku: "3M-2090-48",
                confidence: "medium",
                variancePct: 4.2,
            },
            l3: { lineId: "l3", source: "None", title: "No match", confidence: "low" },
            l4: {
                lineId: "l4",
                source: "PO",
                title: "PO-220184 — Unit Turn Materials",
                confidence: "high",
                variancePct: -1.1,
            },
        },
    },

    inv_2: {
        header: {
            vendorName: "Amazon",
            invoiceNumber: "AMZ-88312",
            invoiceDate: "2026-01-18",
            total: 312.4,
            currency: "USD",
            propertyName: "Cypress Grove Apartments",
        },
        po: {
            poNumber: "PO-220101",
            poVendor: "Amazon",
            poDate: "2026-01-17",
            poTotal: 312.4,
            matchConfidence: "medium",
        },
        pdfUrl: "/placeholder-invoice.pdf",
        lines: [
            {
                id: "l1",
                description: "LED Bulb A19 60W Equivalent",
                qty: 24,
                unitPrice: 2.99,
                lineTotal: 71.76,
                confidence: "high",
            },
            {
                id: "l2",
                description: "Door stop, rubber",
                qty: 10,
                unitPrice: 1.95,
                lineTotal: 19.5,
                confidence: "medium",
            },
            {
                id: "l3",
                description: "Caulk, white",
                qty: 12,
                unitPrice: 5.1,
                lineTotal: 61.2,
                confidence: "medium",
            },
        ],
        matches: {
            l1: {
                lineId: "l1",
                source: "PO",
                title: "PO-220101 — LED Bulbs",
                confidence: "high",
                variancePct: 0,
            },
            l2: {
                lineId: "l2",
                source: "Catalog",
                title: "Door stop — rubber",
                confidence: "medium",
                variancePct: 12.0,
            },
            l3: { lineId: "l3", source: "None", title: "No match", confidence: "low" },
        },
    },

    inv_3: {
        header: {
            vendorName: "Grainger",
            invoiceNumber: "GR-55401",
            invoiceDate: "2026-01-10",
            total: 899.0,
            currency: "USD",
            propertyName: "Cypress Grove Apartments",
        },
        po: {
            poNumber: "PO-219900",
            poVendor: "Grainger",
            poDate: "2026-01-09",
            poTotal: 899.0,
            matchConfidence: "high",
        },
        pdfUrl: "/placeholder-invoice.pdf",
        lines: [
            {
                id: "l1",
                description: "Air filter, MERV 8",
                qty: 20,
                unitPrice: 12.5,
                lineTotal: 250,
                confidence: "high",
            },
            {
                id: "l2",
                description: "Shop towels",
                qty: 6,
                unitPrice: 15,
                lineTotal: 90,
                confidence: "high",
            },
        ],
        matches: {
            l1: {
                lineId: "l1",
                source: "PO",
                title: "PO-219900 — Filters",
                confidence: "high",
                variancePct: 0,
            },
            l2: {
                lineId: "l2",
                source: "Catalog",
                title: "Shop towels",
                confidence: "high",
                variancePct: 0,
            },
        },
    },
};
