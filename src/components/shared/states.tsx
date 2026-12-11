"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, FileQuestion, Inbox, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function LoadingState({
  rows = 3,
  className,
}: {
  rows?: number;
  className?: string;
}) {
  return (
    <Card className={cn("overflow-hidden", className)}>
      <CardContent className="space-y-4 p-5">
        <div className="flex items-center justify-between gap-4">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-6 w-24 rounded-full" />
        </div>
        <div className="space-y-2.5">
          {Array.from({ length: rows }).map((_, index) => (
            <Skeleton key={index} className="h-11 w-full" />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
  className,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <CardContent className="flex flex-col items-center justify-center px-6 py-12 text-center">
        <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--text-muted)]">
          {icon ?? <Inbox className="size-5" />}
        </div>
        <h3 className="text-base font-semibold text-[var(--text-primary)]">
          {title}
        </h3>
        <p className="mt-1 max-w-md text-sm text-[var(--text-muted)] leading-relaxed">
          {description}
        </p>
        {action ? <div className="mt-4">{action}</div> : null}
      </CardContent>
    </Card>
  );
}

export function ErrorState({
  title,
  description,
  retryLabel,
  onRetry,
  className,
}: {
  title: string;
  description: string;
  retryLabel?: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <Card
      role="alert"
      className={cn("border-[var(--status-critical-border)]", className)}
    >
      <CardContent className="flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--status-critical-bg)] text-[var(--status-critical-text)]">
            <AlertTriangle className="size-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              {title}
            </h3>
            <p className="mt-1 text-sm text-[var(--text-muted)] leading-relaxed">
              {description}
            </p>
          </div>
        </div>
        {onRetry && retryLabel ? (
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw className="size-3.5" />
            <span>{retryLabel}</span>
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function NotFoundState({
  code = "404",
  title,
  description,
  backHref,
  backLabel,
}: {
  code?: string;
  title: string;
  description: string;
  backHref: string;
  backLabel: string;
}) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col items-center p-8 text-center">
          <div className="mb-3 flex size-12 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-primary)]">
            <FileQuestion className="size-6" />
          </div>
          <span className="font-mono text-xs font-semibold tracking-widest text-[var(--text-muted)]">
            {code}
          </span>
          <h1 className="mt-1 text-xl font-semibold text-[var(--text-primary)]">
            {title}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
            {description}
          </p>
          <Button asChild className="mt-6">
            <Link href={backHref}>{backLabel}</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
