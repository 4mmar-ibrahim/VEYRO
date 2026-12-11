import * as React from "react";
import { cn } from "@/lib/utils";

interface VeyroLogoProps {
  size?: "sm" | "md" | "lg";
  showTagline?: boolean;
  tagline?: string;
  className?: string;
}

export function VeyroLogo({
  size = "md",
  showTagline = false,
  tagline = "Smart Vehicle Management Platform",
  className,
}: VeyroLogoProps) {
  const uid = React.useId().replace(/:/g, "");
  const arcGradId = `veyro-arc-${uid}`;
  const brandGradId = `veyro-brand-${uid}`;
  const iconDim =
    size === "lg" ? "h-24 w-28" : size === "md" ? "size-9" : "size-7";
  const textSize =
    size === "lg"
      ? "text-4xl tracking-tight"
      : size === "md"
        ? "text-xl tracking-tight"
        : "text-lg tracking-tight";

  if (size === "lg") {
    return (
      <div
        className={cn(
          "inline-flex flex-col items-center text-center",
          className,
        )}
      >
        <svg
          viewBox="0 0 180 112"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className={cn(iconDim)}
        >
          <defs>
            <linearGradient
              id={arcGradId}
              x1="15"
              y1="10"
              x2="165"
              y2="95"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#0088FF" />
              <stop offset="100%" stopColor="#0A3A75" />
            </linearGradient>
          </defs>
          {/* Outer Blue Speed Arc */}
          <path
            d="M36 44C49 18 82 6 116 14C133 18 148 28 158 42"
            stroke={`url(#${arcGradId})`}
            strokeWidth="5"
            strokeLinecap="round"
          />
          {/* Subtle Mechanical Gear */}
          <g transform="translate(110 24)" opacity="0.9">
            <circle
              cx="22"
              cy="22"
              r="14"
              stroke="#64748B"
              strokeWidth="6"
              strokeDasharray="6 4"
            />
            <circle cx="22" cy="22" r="7" fill="#007BFF" />
          </g>
          {/* Diagnostic Screen Icon */}
          <rect
            x="24"
            y="34"
            width="42"
            height="30"
            rx="5"
            fill="#0F172A"
            stroke="#007BFF"
            strokeWidth="2.5"
          />
          <path
            d="M30 52L36 46L41 54L48 42L54 50H60"
            stroke="#38BDF8"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Stylized Connected Car Silhouette */}
          <path
            d="M34 86C34 86 48 64 78 60C106 56 132 62 150 74L158 84C158 88 154 90 148 90H42C36 90 32 88 34 86Z"
            fill="#0F172A"
          />
          <path
            d="M58 70C68 62 92 60 112 64L126 72H56L58 70Z"
            fill="#38BDF8"
            opacity="0.85"
          />
          {/* Pulse Line */}
          <path
            d="M96 81H114L120 74L126 86L131 81H144"
            stroke="#00D2FF"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="62" cy="90" r="9" fill="#0F172A" stroke="#38BDF8" strokeWidth="3" />
          <circle cx="134" cy="90" r="9" fill="#0F172A" stroke="#38BDF8" strokeWidth="3" />
        </svg>

        <span
          className={cn(
            "mt-1 font-black italic tracking-tight text-[#0A2540] dark:text-white leading-none",
            textSize,
          )}
        >
          <span className="text-[var(--brand-primary)]">V</span>EYRO
        </span>
        {showTagline ? (
          <span className="mt-1.5 text-xs font-semibold text-[var(--text-secondary)]">
            {tagline}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div className={cn("inline-flex items-center gap-2", className)}>
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={cn(iconDim, "shrink-0")}
      >
        <defs>
          <linearGradient
            id={brandGradId}
            x1="8"
            y1="8"
            x2="56"
            y2="56"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#0088FF" />
            <stop offset="100%" stopColor="#005CE6" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="18" fill={`url(#${brandGradId})`} />
        <path
          d="M16 21C20.5 14.5 27.5 11 32 11C39.5 11 46 15.8 49.2 22.5"
          stroke="rgba(255,255,255,0.5)"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <path
          d="M18 22L32 47L46 22"
          stroke="#FFFFFF"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="32" cy="24" r="3.5" fill="#93C5FD" />
      </svg>

      <div className="flex flex-col">
        <span
          className={cn(
            "font-black italic leading-none text-[#0A2540] dark:text-white",
            textSize,
          )}
        >
          <span className="text-[var(--brand-primary)]">V</span>EYRO
        </span>
      </div>
    </div>
  );
}
