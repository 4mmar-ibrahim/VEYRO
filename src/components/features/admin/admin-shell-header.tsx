"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Locale } from "@/types/veyro";

export interface AdminBreadcrumbItem {
  label: string;
  href?: string;
}

interface AdminShellHeaderProps {
  locale: Locale;
  title: string;
  subtitle?: string;
  breadcrumbs: AdminBreadcrumbItem[];
  backHref?: string;
  backLabel?: string;
  actions?: React.ReactNode;
}

export function AdminShellHeader({
  locale,
  title,
  subtitle,
  breadcrumbs,
  backHref,
  backLabel,
  actions,
}: AdminShellHeaderProps) {
  const SeparatorIcon = locale === "ar" ? ChevronLeft : ChevronRight;
  const BackIcon = locale === "ar" ? ArrowRight : ArrowLeft;

  return (
    <div className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-gradient-to-br from-[#f4f8ff] via-[var(--bg-surface)] to-[#edf4ff] p-4 shadow-[var(--shadow-xs)] dark:from-slate-800/80 dark:via-slate-900 dark:to-slate-900 sm:p-5">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]"
      >
        {breadcrumbs.map((crumb, index) => (
          <React.Fragment key={`${crumb.label}-${index}`}>
            {index > 0 ? <SeparatorIcon className="size-3.5 shrink-0" /> : null}
            {crumb.href ? (
              <Link
                href={crumb.href}
                className="font-medium transition-colors hover:text-[var(--text-primary)]"
              >
                {crumb.label}
              </Link>
            ) : (
              <span className="font-semibold text-[var(--text-primary)]">
                {crumb.label}
              </span>
            )}
          </React.Fragment>
        ))}
      </nav>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          {backHref && backLabel ? (
            <div className="mb-1">
              <Button asChild variant="ghost" size="sm" className="-ms-2 h-7 px-2 text-xs">
                <Link href={backHref}>
                  <BackIcon className="size-3.5" />
                  <span>{backLabel}</span>
                </Link>
              </Button>
            </div>
          ) : null}
          <h1 className="text-xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-2xl">
            {title}
          </h1>
          {subtitle ? (
            <p className="text-xs leading-relaxed text-[var(--text-muted)] sm:text-sm">
              {subtitle}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {actions}
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface AdminPaginationBarProps {
  totalItems: number;
  page: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  showingLabelTemplate: string;
  pageOfLabelTemplate: string;
  prevLabel: string;
  nextLabel: string;
}

export function AdminPaginationBar({
  totalItems,
  page,
  pageSize,
  onPageChange,
  showingLabelTemplate,
  pageOfLabelTemplate,
  prevLabel,
  nextLabel,
}: AdminPaginationBarProps) {
  if (totalItems === 0) return null;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);

  const showingText = showingLabelTemplate
    .replace("{start}", String(start))
    .replace("{end}", String(end))
    .replace("{total}", String(totalItems));
  const pageText = pageOfLabelTemplate
    .replace("{page}", String(safePage))
    .replace("{totalPages}", String(totalPages));

  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-4 py-3 text-xs text-[var(--text-muted)] sm:flex-row">
      <span>{showingText}</span>
      {totalPages > 1 ? (
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
          >
            {prevLabel}
          </Button>
          <span className="font-medium tabular-nums text-[var(--text-secondary)]">
            {pageText}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
          >
            {nextLabel}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
