import * as React from "react";

type Step = 1 | 2;

export default function CompactStepper2({
    step,
    onStepChange,
}: {
    step: Step;
    onStepChange?: (step: Step) => void;
}) {
    const steps: Array<{ n: 1 | 2; label: string }> = [
        { n: 1, label: "Ingest" },
        { n: 2, label: "Review" },
    ];

    return (
        <div className="flex items-center gap-2 overflow-x-auto">
            {steps.map((s, idx) => {
                const isDone = s.n < step;
                const isActive = s.n === step;

                const clickable = typeof onStepChange === "function";
                const handleClick = () => {
                    if (!clickable) return;
                    onStepChange(s.n);
                };

                return (
                    <div key={s.n} className="flex items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={handleClick}
                            disabled={!clickable}
                            className={[
                                "flex items-center gap-2 rounded-full",
                                clickable ? "cursor-pointer hover:opacity-90" : "cursor-default",
                                // keep focus visible on the whole chip
                                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                            ].join(" ")}
                            aria-current={isActive ? "step" : undefined}
                        >
                            <div
                                className={`grid h-7 w-7 place-items-center rounded-full border text-xs font-semibold transition-colors ${isActive
                                        ? "bg-primary text-primary-foreground border-primary"
                                        : isDone
                                            ? "bg-muted border-muted-foreground/20 text-foreground"
                                            : "bg-background text-muted-foreground"
                                    }`}
                            >
                                {s.n}
                            </div>

                            <p
                                className={`text-xs font-medium whitespace-nowrap ${isActive ? "text-foreground" : "text-muted-foreground"
                                    }`}
                            >
                                {s.label}
                            </p>
                        </button>

                        {idx < steps.length - 1 && (
                            <div
                                className={`mx-1 h-[2px] w-8 rounded-full ${isDone ? "bg-primary/50" : "bg-muted"
                                    }`}
                                aria-hidden="true"
                            />
                        )}
                    </div>
                );
            })}
        </div>
    );
}
