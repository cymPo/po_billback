"use client";

import * as React from "react";
import {
    UploadCloud,
    FileText,
    Loader2,
    CheckCircle2,
    XCircle,
    ArrowRight,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

import RecentInvoices from "./recent-invoices";


import type {
    UploadFile,
    ExtractResult,
    MatchStatus,
} from "../_components/types";

type Row = ExtractResult & {
    processingStage?: "Uploading" | "Extracting" | "Matching" | "Saving" | "Done";
    processingProgress?: number; // 0..100
};

type ApiResult = {
    status?: MatchStatus;
    vendor?: string;
    invoiceNumber?: string;
    poNumber?: string;
    totalAmount?: number | null;
    taxAmount?: number | null;
    items?: unknown[];
    match?: { score?: number | null } | null;
    notes?: string | null;
    storagePath?: string | null;
};

function truncateFilename(name: string, max = 32) {
    if (!name) return "";
    if (name.length <= max) return name;
    return name.slice(0, Math.max(0, max - 1)) + "…";
}

function isPdf(file: File) {
    return (
        file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")
    );
}

function badgeVariantForStatus(
    status: MatchStatus
): "default" | "secondary" | "destructive" | "outline" {
    if (status === "Matched") return "default";
    if (status === "Needs Review") return "secondary";
    if (status === "No Match") return "outline";
    if (status === "Failed") return "destructive";
    return "secondary";
}

function labelForStatus(status: MatchStatus) {
    return status;
}

function fileKey(f: File) {
    return `${f.name}::${f.size}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

function isApiResult(value: unknown): value is ApiResult {
    return isRecord(value);
}

const NOTE_ERROR_MARKERS = [
    "missing gemini_api_key",
    "no readable pdf text found",
    "gemini returned invalid json",
    "failed to process invoice",
];

function shouldShowNotes(status: MatchStatus | "Failed", notes: string | null | undefined) {
    if (!notes) return false;
    if (status === "Failed") return true;
    const lower = notes.toLowerCase();
    return NOTE_ERROR_MARKERS.some((marker) => lower.includes(marker));
}

export default function IngestStep({ onContinue }: { onContinue: () => void }) {
    const [uploads, setUploads] = React.useState<UploadFile[]>([]);
    const [results, setResults] = React.useState<Row[]>([]);
    const [isBusy, setIsBusy] = React.useState(false);
    const [dragActive, setDragActive] = React.useState(false);
    const [infoMsg, setInfoMsg] = React.useState<string | null>(null);

    const isBusyRef = React.useRef(false);
    const pendingRef = React.useRef<UploadFile[]>([]);
    const uploadsRef = React.useRef<UploadFile[]>([]);
    const inputRef = React.useRef<HTMLInputElement | null>(null);

    React.useEffect(() => {
        uploadsRef.current = uploads;
    }, [uploads]);

    function updateResultByUploadId(uploadId: string, patch: Partial<Row>) {
        setResults((prev) =>
            prev.map((r) => (r.uploadId === uploadId ? { ...r, ...patch } : r))
        );
    }

    function openPicker() {
        inputRef.current?.click();
    }

    function addFiles(fileList: FileList | File[]) {
        setInfoMsg(null);

        const arr = Array.from(fileList);
        const pdfs = arr.filter(isPdf);
        if (pdfs.length === 0) return;

        // Detect duplicates in the current session (same filename + size)
        const existing = new Set(uploadsRef.current.map((u) => fileKey(u.file)));
        const uniqueFiles: File[] = [];
        const duplicates: File[] = [];

        for (const f of pdfs) {
            const k = fileKey(f);
            if (existing.has(k)) duplicates.push(f);
            else uniqueFiles.push(f);
        }

        if (duplicates.length > 0) {
            setInfoMsg(
                `Skipped ${duplicates.length} duplicate file${duplicates.length > 1 ? "s" : ""
                }.`
            );
        }

        if (uniqueFiles.length === 0) return;

        const newUploads = uniqueFiles.map((file): UploadFile => ({
            id: crypto.randomUUID(),
            file,
            status: "uploading",
            progress: 0,
        }));

        setUploads((prev) => [...newUploads, ...prev]);

        // enqueue only NEW unique uploads
        pendingRef.current.push(...newUploads);
        void kickProcess();

        // placeholders for immediate UI
        const placeholders = newUploads.map((u): Row => ({
            id: crypto.randomUUID(),
            uploadId: u.id,
            fileName: u.file.name,
            status: "Processing",
            vendor: "Uploading…",
            invoiceNumber: "—",
            poNumber: "—",
            totalAmount: null,
            taxAmount: null,
            itemsCount: 0,
            confidence: null,
            notes: null,
            storagePath: null,

            processingStage: "Uploading",
            processingProgress: 10,
        }));

        setResults((prev) => [...placeholders, ...prev]);
    }

    async function processIngestionQueue(currentUploads: UploadFile[], concurrency = 2) {
        let idx = 0;

        async function runOne(u: UploadFile) {
            updateResultByUploadId(u.id, {
                status: "Processing",
                vendor: "Extracting...",
                invoiceNumber: "-",
                poNumber: "-",
                totalAmount: null,
                taxAmount: null,
                itemsCount: 0,
                confidence: null,
                notes: null,
                storagePath: null,
                processingStage: "Extracting",
                processingProgress: 35,
            });

            updateResultByUploadId(u.id, {
                processingStage: "Matching",
                processingProgress: 70,
                vendor: "Matching...",
            });

            const form = new FormData();
            form.append("files", u.file);

            const res = await fetch("/api/invoice-ingestion", {
                method: "POST",
                body: form,
            });

            const json = (await res.json()) as
                | { ok: true; results: unknown[] }
                | { ok?: false; error?: string };

            if (!res.ok || !("ok" in json) || json.ok !== true) {
                updateResultByUploadId(u.id, {
                    status: "Failed",
                    vendor: "Failed",
                    notes:
                        "error" in json
                            ? json.error ?? "Failed to process invoice"
                            : "Failed to process invoice",
                    processingStage: "Done",
                    processingProgress: 100,
                });

                setUploads((prev) =>
                    prev.map((x) => (x.id === u.id ? { ...x, status: "done" } : x))
                );
                return;
            }

            const first = Array.isArray(json.results) ? json.results[0] : null;
            const api = isApiResult(first) ? first : null;

            updateResultByUploadId(u.id, {
                processingStage: "Saving",
                processingProgress: 90,
                vendor: "Saving...",
            });

            // api.match.score is already 0..100
            const confidence =
                api && api.match && typeof api.match.score === "number" ? api.match.score : null;

            updateResultByUploadId(u.id, {
                status: (api?.status as MatchStatus) ?? "Needs Review",
                vendor: api?.vendor ?? "Unknown Vendor",
                invoiceNumber: api?.invoiceNumber ?? "-",
                poNumber: api?.poNumber ?? "-",
                totalAmount: typeof api?.totalAmount === "number" ? api.totalAmount : null,
                taxAmount: typeof api?.taxAmount === "number" ? api.taxAmount : null,
                itemsCount: Array.isArray(api?.items) ? api.items.length : 0,
                confidence,
                notes: typeof api?.notes === "string" ? api.notes : null,
                storagePath: typeof api?.storagePath === "string" ? api.storagePath : null,
                processingStage: "Done",
                processingProgress: 100,
            });

            setUploads((prev) =>
                prev.map((x) => (x.id === u.id ? { ...x, status: "done" } : x))
            );
        }

        async function worker() {
            while (true) {
                const current = idx;
                idx += 1;
                if (current >= currentUploads.length) return;
                await runOne(currentUploads[current]);
            }
        }

        await Promise.all(
            Array.from({ length: Math.max(1, concurrency) }, () => worker())
        );
    }
    async function kickProcess() {
        if (isBusyRef.current) return;

        const batch = pendingRef.current.splice(0);
        if (batch.length === 0) return;

        isBusyRef.current = true;
        setIsBusy(true);

        try {
            await processIngestionQueue(batch, 2);
            // ✅ Stay on Step 1 (no auto jump)
        } finally {
            isBusyRef.current = false;
            setIsBusy(false);

            if (pendingRef.current.length > 0) {
                void kickProcess();
            }
        }
    }

    const canGoReview =
        results.some(
            (r) => r.status !== "Processing" && r.status !== "Failed"
        ) && results.length > 0;

    return (
        <div className="space-y-4">
            <Card className="p-4">
                <div
                    className={[
                        "relative rounded-xl border border-dashed p-6 transition cursor-pointer",
                        dragActive ? "bg-muted/50" : "bg-background",
                    ].join(" ")}
                    role="button"
                    tabIndex={0}
                    onClick={openPicker}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            openPicker();
                        }
                    }}
                    onDragEnter={(e) => {
                        e.preventDefault();
                        setDragActive(true);
                    }}
                    onDragOver={(e) => {
                        e.preventDefault();
                        setDragActive(true);
                    }}
                    onDragLeave={(e) => {
                        e.preventDefault();
                        setDragActive(false);
                    }}
                    onDrop={(e) => {
                        e.preventDefault();
                        setDragActive(false);
                        if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
                    }}
                >
                    <div className="flex flex-col items-center gap-2 text-center">
                        <div className="grid h-12 w-12 place-items-center rounded-2xl bg-muted">
                            <UploadCloud className="h-5 w-5" />
                        </div>

                        <div>
                            <p className="text-sm font-medium">
                                Drag & drop invoices here, or click anywhere to upload
                            </p>
                            <p className="text-xs text-muted-foreground">
                                PDF only • You can upload multiple files
                            </p>
                        </div>

                        <div className="mt-2 flex items-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    openPicker();
                                }}
                            >
                                Choose files
                            </Button>

                            {isBusy ? (
                                <div className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                    Processing
                                </div>
                            ) : null}

                            <Button
                                type="button"
                                className="ml-1"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onContinue();
                                }}
                                disabled={!canGoReview}
                            >
                                Go to Review
                                <ArrowRight className="ml-2 h-4 w-4" />
                            </Button>
                        </div>

                        {infoMsg ? (
                            <div className="mt-2 text-xs text-muted-foreground">{infoMsg}</div>
                        ) : null}

                        <input
                            ref={inputRef}
                            className="hidden"
                            type="file"
                            accept="application/pdf"
                            multiple
                            onChange={(e) => {
                                if (!e.target.files) return;
                                addFiles(e.target.files);
                                e.currentTarget.value = "";
                            }}
                        />
                    </div>
                </div>
            </Card>

            {/* Results */}
            <div className="space-y-2">
                {(
                    results.map((r) => {
                        const statusIcon =
                            r.status === "Processing" ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : r.status === "Failed" ? (
                                <XCircle className="h-4 w-4" />
                            ) : (
                                <CheckCircle2 className="h-4 w-4" />
                            );

                        return (
                            <Card key={r.id} className="p-4">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <FileText className="h-4 w-4 text-muted-foreground" />
                                            <Badge
                                                variant={badgeVariantForStatus(r.status)}
                                                className="gap-1"
                                            >
                                                {statusIcon}
                                                {labelForStatus(r.status)}
                                            </Badge>
                                        </div>

                                        <div className="mt-2 truncate text-sm font-semibold">
                                            {r.vendor || "Unknown Vendor"}
                                        </div>

                                        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                            <span>
                                                Invoice#:{" "}
                                                <span className="font-medium text-foreground">
                                                    {r.invoiceNumber || "-"}
                                                </span>
                                            </span>
                                            <span>
                                                PO#:{" "}
                                                <span className="font-medium text-foreground">
                                                    {r.poNumber || "-"}
                                                </span>
                                            </span>
                                        </div>

                                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                            <span>
                                                Total:{" "}
                                                <span className="font-medium text-foreground tabular-nums">
                                                    {typeof r.totalAmount === "number"
                                                        ? r.totalAmount.toLocaleString("en-US", {
                                                            style: "currency",
                                                            currency: "USD",
                                                        })
                                                        : "-"}
                                                </span>
                                            </span>

                                            <span>•</span>

                                            <span>
                                                Items:{" "}
                                                <span className="font-medium text-foreground">
                                                    {r.itemsCount}
                                                </span>
                                            </span>

                                            {typeof r.confidence === "number" ? (
                                                <>
                                                    <span>•</span>
                                                    <span>
                                                        Confidence:{" "}
                                                        <span className="font-medium text-foreground">
                                                            {r.confidence}%
                                                        </span>
                                                    </span>
                                                </>
                                            ) : null}
                                        </div>

                                        {r.status === "Processing" ? (
                                            <div className="mt-2">
                                                <div className="mb-1 flex items-center justify-between text-[11px] text-muted-foreground">
                                                    <span>{r.processingStage ?? "Processing"}</span>
                                                    <span>
                                                        {typeof r.processingProgress === "number"
                                                            ? `${r.processingProgress}%`
                                                            : ""}
                                                    </span>
                                                </div>

                                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                                    <div
                                                        className="h-full rounded-full bg-primary transition-all duration-300"
                                                        style={{ width: `${r.processingProgress ?? 15}%` }}
                                                    />
                                                </div>
                                            </div>
                                        ) : null}

                                        <div
                                            className="mt-1 truncate text-[10px] text-muted-foreground"
                                            title={r.fileName}
                                        >
                                            {truncateFilename(r.fileName, 36)}
                                        </div>

                                        {shouldShowNotes(r.status, r.notes) ? (
                                            <div className="mt-2 text-xs text-destructive">
                                                {r.notes}
                                            </div>
                                        ) : null}
                                    </div>
                                </div>
                            </Card>
                        );
                    })
                )}
            </div>

            <RecentInvoices />

        </div>
    );
}
