import { cva, type VariantProps } from "class-variance-authority";
import { AlertTriangle, Check, Info, OctagonAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import type { StatusTone } from "@/types/veyro";

const statusChipVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
  {
    variants: {
      tone: {
        healthy:
          "border-[var(--status-healthy-border)] bg-[var(--status-healthy-bg)] text-[var(--status-healthy-text)]",
        warning:
          "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]",
        critical:
          "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] text-[var(--status-critical-text)]",
        info: "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info-text)]",
        neutral:
          "border-[var(--status-neutral-border)] bg-[var(--status-neutral-bg)] text-[var(--status-neutral-text)]",
      },
    },
    defaultVariants: {
      tone: "neutral",
    },
  },
);

const iconColorByTone: Record<StatusTone, string> = {
  healthy: "text-[var(--status-healthy-dot)]",
  warning: "text-[var(--status-warning-dot)]",
  critical: "text-[var(--status-critical-dot)]",
  info: "text-[var(--status-info-dot)]",
  neutral: "bg-[var(--status-neutral-dot)]",
};

function ToneIndicator({ tone }: { tone: StatusTone }) {
  switch (tone) {
    case "healthy":
      return (
        <Check
          aria-hidden="true"
          className={cn("size-3 shrink-0", iconColorByTone[tone])}
        />
      );
    case "warning":
      return (
        <AlertTriangle
          aria-hidden="true"
          className={cn("size-3 shrink-0", iconColorByTone[tone])}
        />
      );
    case "critical":
      return (
        <OctagonAlert
          aria-hidden="true"
          className={cn("size-3 shrink-0", iconColorByTone[tone])}
        />
      );
    case "info":
      return (
        <Info
          aria-hidden="true"
          className={cn("size-3 shrink-0", iconColorByTone[tone])}
        />
      );
    case "neutral":
      return (
        <span
          aria-hidden="true"
          className={cn("size-1.5 shrink-0 rounded-full", iconColorByTone[tone])}
        />
      );
  }
}

export interface StatusChipProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof statusChipVariants> {
  tone?: StatusTone;
  withDot?: boolean;
}

export function StatusChip({
  tone = "neutral",
  withDot = true,
  className,
  children,
  ...props
}: StatusChipProps) {
  return (
    <span className={cn(statusChipVariants({ tone }), className)} {...props}>
      {withDot ? <ToneIndicator tone={tone} /> : null}
      <span>{children}</span>
    </span>
  );
}
