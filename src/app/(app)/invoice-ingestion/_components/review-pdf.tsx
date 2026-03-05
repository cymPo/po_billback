"use client";

import * as React from "react";
import { Columns2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

export type PdfPlacement = "docked" | "drawer";

export function ReviewPdf({
    src,
    placement,
    showDocked,
    drawerOpen,
    onPlacementChange,
    onShowDockedChange,
    onDrawerOpenChange,
}: {
    src: string; // pass "" when not available
    placement: PdfPlacement;
    showDocked: boolean;
    drawerOpen: boolean;
    onPlacementChange: (p: PdfPlacement) => void;
    onShowDockedChange: (v: boolean) => void;
    onDrawerOpenChange: (v: boolean) => void;
}) {
    const showRightPanel = placement === "docked" && showDocked;

    return (
        <>
            {/* Docked PDF viewer (optional) */}
            {showRightPanel ? (
                <Card className="rounded-2xl">
                    <CardHeader className="flex flex-row items-center justify-end gap-2">
                        <Button
                            variant="outline"
                            className="rounded-xl"
                            onClick={() => onShowDockedChange(false)}
                        >
                            Hide
                            <X className="ml-2 h-4 w-4" />
                        </Button>
                    </CardHeader>

                    <CardContent>
                        <div className="rounded-2xl border overflow-hidden">
                            {src ? (
                                <iframe title="Invoice PDF" src={src} className="h-[calc(100vh-240px)] w-full" />
                            ) : (
                                <div className="p-4 text-sm text-muted-foreground">No PDF source for this invoice.</div>
                            )}
                        </div>
                    </CardContent>
                </Card>
            ) : null}

            {/* PDF Drawer (right) */}
            <Sheet open={drawerOpen} onOpenChange={onDrawerOpenChange}>
                <SheetContent
                    side="right"
                    // NOTE: Shadcn SheetContent includes a default max-width (e.g. sm:max-w-sm).
                    // Use ! to override reliably on desktop.
                    className="p-0 h-screen max-h-screen overflow-hidden
  !w-[98vw]
  sm:!w-[70vw]
  md:!w-[55vw]
  lg:!w-[40vw]
  !max-w-none
  min-w-[360px]
  max-w-[860px]"
                >
                    <SheetTitle className="sr-only">Invoice PDF Source</SheetTitle>
                    <div className="flex h-full flex-col">
                        {/* Drawer header: Dock (left) */}
                        <div className="border-b bg-background p-4">
                            <div className="flex items-center justify-start gap-3">
                                <Button
                                    variant="outline"
                                    className="rounded-xl"
                                    onClick={() => {
                                        onPlacementChange("docked");
                                        onShowDockedChange(true);
                                        onDrawerOpenChange(false);
                                    }}
                                >
                                    Dock
                                    <Columns2 className="ml-2 h-4 w-4" />
                                </Button>
                            </div>
                        </div>

                        <div className="flex-1 min-h-0 p-4">
                            <div className="h-full rounded-2xl border overflow-hidden">
                                {src ? (
                                    <iframe title="Invoice PDF Drawer" src={src} className="h-full w-full" />
                                ) : (
                                    <div className="p-4 text-sm text-muted-foreground">No PDF source for this invoice.</div>
                                )}
                            </div>
                        </div>
                    </div>
                </SheetContent>
            </Sheet>
        </>
    );
}
