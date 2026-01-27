"use client";

import * as React from "react";
import { PanelRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

import { InvoiceDrawer } from "./invoice-drawer";
import { PoCompareForm } from "./po-compare-form";
import { ReviewPdf, type PdfPlacement } from "./review-pdf";
import { LineItemsCompare } from "./line-items-compare";


import { useInvoiceQueue } from "../_hooks/invoice-queue";
import { usePdfSource } from "../_hooks/pdf-source";

export default function ReviewStep(_props: { onBack?: () => void }) {
    const { invoices, loading, error, refresh } = useInvoiceQueue();
    const [selectedInvoiceId, setSelectedInvoiceId] = React.useState<string>("");

    // PDF state (default: drawer mode)
    const [pdfPlacement, setPdfPlacement] = React.useState<PdfPlacement>("drawer");
    const [pdfDrawerOpen, setPdfDrawerOpen] = React.useState<boolean>(false);
    const [showDockedPdf, setShowDockedPdf] = React.useState<boolean>(false);
    const [lineItemsNonce, setLineItemsNonce] = React.useState(0);

    // Auto-select first invoice when data arrives
    React.useEffect(() => {
        if (!selectedInvoiceId && invoices.length > 0) {
            setSelectedInvoiceId(invoices[0].id);
        }
    }, [invoices, selectedInvoiceId]);

    const selected = React.useMemo(
        () => invoices.find((i) => i.id === selectedInvoiceId),
        [invoices, selectedInvoiceId]
    );

    // Public bucket URL source (bucket is public now)
    const pdf = usePdfSource(selected?.storagePath, {
        bucket: "invoices",
        folder: "invoice-ingestion",
    });

    const showRightPanel = pdfPlacement === "docked" && showDockedPdf;

    return (
        <div className={"grid gap-4 " + (showRightPanel ? "lg:grid-cols-2" : "lg:grid-cols-1")}>
            {/* LEFT: Review data */}
            <Card className="rounded-2xl">
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    {/* Left: invoice drawer button */}
                    <div className="flex min-w-0 items-center gap-2">
                        <InvoiceDrawer invoices={invoices} selectedId={selectedInvoiceId} onSelect={setSelectedInvoiceId} />
                    </div>

                    {/* Right: PDF source */}
                    <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                        <Button
                            variant="outline"
                            className="rounded-xl"
                            onClick={() => {
                                setPdfPlacement("drawer");
                                setShowDockedPdf(false);
                                setPdfDrawerOpen(true);
                            }}
                            disabled={!selectedInvoiceId || pdf.loading}
                            title={!selectedInvoiceId ? "Select an invoice first" : undefined}
                        >
                            PDF Source
                            <PanelRight className="ml-2 h-4 w-4" />
                        </Button>
                    </div>
                </CardHeader>

                <CardContent className="space-y-3">
                    {loading ? <div className="text-sm text-muted-foreground">Loading invoices…</div> : null}
                    {error ? <div className="text-sm text-destructive">Error: {error}</div> : null}

                    {pdf.loading ? <div className="text-sm text-muted-foreground">Loading PDF…</div> : null}
                    {pdf.error ? <div className="text-sm text-destructive">PDF error: {pdf.error}</div> : null}

                    {/* Extracted vs matched PO (form-like compare) */}
                    <PoCompareForm
                        extracted={{
                            vendor: selected?.vendor ?? null,
                            invoiceNumber: selected?.invoiceNumber ?? null,
                            poNumber: selected?.poNumber ?? null,
                            invoiceDate: selected?.invoiceDate ?? null,
                            dueDate: selected?.dueDate ?? null,
                            postingDate: selected?.postingDate ?? null,
                            totalAmount: typeof selected?.totalAmount === "number" ? selected.totalAmount : null,
                            taxAmount: typeof selected?.taxAmount === "number" ? selected.taxAmount : null,
                            matchedPurchasedProductId: selected?.matchedPurchasedProductId ?? null,
                        }}
                        invoiceId={selectedInvoiceId}
                        onLinked={() => {
                            void refresh();
                            setLineItemsNonce((v) => v + 1);
                        }}
                    />

                    {/* Section 2: Line items (next) */}
                    <div className="rounded-2xl border p-4">
                        <LineItemsCompare
                            key={`${selectedInvoiceId}:${lineItemsNonce}`}
                            ingestedInvoiceId={selectedInvoiceId}
                            stackGlInRow={showRightPanel}
                        />

                    </div>
                </CardContent>
            </Card>

            {/* RIGHT: PDF component (docked + drawer) */}
            <ReviewPdf
                src={pdf.url}
                placement={pdfPlacement}
                showDocked={showDockedPdf}
                drawerOpen={pdfDrawerOpen}
                onPlacementChange={setPdfPlacement}
                onShowDockedChange={setShowDockedPdf}
                onDrawerOpenChange={setPdfDrawerOpen}
            />
        </div>
    );
}
