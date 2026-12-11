"use client";

import * as React from "react";

interface WheelProps {
  cx: number;
  cy: number;
}

function SpinningWheel({ cx, cy }: WheelProps) {
  return (
    <g className="veyro-wheel-spin">
      {/* Outer tire defines exact centered bounding box for rotation */}
      <circle cx={cx} cy={cy} r="13.5" fill="#1e293b" />
      <circle cx={cx} cy={cy} r="10.2" fill="#334155" />
      <circle cx={cx} cy={cy} r="8.2" fill="#e2e8f0" />
      {/* 5 crisp rotating alloy spokes */}
      <line
        x1={cx}
        y1={cy - 7.5}
        x2={cx}
        y2={cy + 7.5}
        stroke="#475569"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <line
        x1={cx - 7.1}
        y1={cy - 2.3}
        x2={cx + 7.1}
        y2={cy + 2.3}
        stroke="#475569"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <line
        x1={cx - 4.4}
        y1={cy + 6.1}
        x2={cx + 4.4}
        y2={cy - 6.1}
        stroke="#475569"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      {/* Blue VEYRO center hub */}
      <circle cx={cx} cy={cy} r="3.2" fill="#007bff" />
      <circle cx={cx} cy={cy} r="1.3" fill="#ffffff" />
    </g>
  );
}

interface DriverHeroCarSceneProps {
  showcase?: boolean;
}

/**
 * Compact or showcase continuous illustrated driving scene with stylized VEYRO character car and spinning wheels.
 */
export function DriverHeroCarScene({
  showcase = false,
}: DriverHeroCarSceneProps) {
  return (
    <div
      dir="ltr"
      aria-hidden="true"
      className={`relative w-full overflow-hidden rounded-2xl border border-[var(--brand-soft-border)]/70 bg-gradient-to-b from-[#eaf3ff] via-[#f4f8ff] to-[#dfe9f7] shadow-inner dark:border-white/10 dark:from-[#0e1b30] dark:via-[#13233e] dark:to-[#0f172a] ${
        showcase ? "h-40 sm:h-48" : "h-24 sm:h-28"
      }`}
    >
      {/* Distant soft scrolling clouds & city silhouette */}
      <div className="veyro-parallax-slow pointer-events-none absolute inset-x-0 bottom-6 flex h-12 w-[200%] items-end opacity-40 dark:opacity-25">
        <svg
          viewBox="0 0 800 60"
          preserveAspectRatio="none"
          className="h-full w-1/2"
        >
          <path
            d="M0,60 L0,42 L26,42 L26,28 L52,28 L52,44 L88,44 L88,20 L118,20 L118,46 L156,46 L156,32 L190,32 L190,48 L240,48 L240,24 L274,24 L274,44 L318,44 L318,34 L360,34 L360,48 L410,48 L410,18 L442,18 L442,42 L486,42 L486,30 L530,30 L530,48 L585,48 L585,24 L615,24 L615,44 L665,44 L665,34 L710,34 L710,46 L760,46 L760,26 L800,26 L800,60 Z"
            fill="#93c5fd"
          />
        </svg>
        <svg
          viewBox="0 0 800 60"
          preserveAspectRatio="none"
          className="h-full w-1/2"
        >
          <path
            d="M0,60 L0,42 L26,42 L26,28 L52,28 L52,44 L88,44 L88,20 L118,20 L118,46 L156,46 L156,32 L190,32 L190,48 L240,48 L240,24 L274,24 L274,44 L318,44 L318,34 L360,34 L360,48 L410,48 L410,18 L442,18 L442,42 L486,42 L486,30 L530,30 L530,48 L585,48 L585,24 L615,24 L615,44 L665,44 L665,34 L710,34 L710,46 L760,46 L760,26 L800,26 L800,60 Z"
            fill="#93c5fd"
          />
        </svg>
      </div>

      {/* Passing aerodynamic breeze lines */}
      <span
        className="veyro-speed-streak pointer-events-none absolute top-[22%] left-0 h-[2px] w-16 rounded-full bg-gradient-to-r from-transparent via-white to-transparent"
        style={{ animationDelay: "0s" }}
      />
      <span
        className="veyro-speed-streak pointer-events-none absolute top-[40%] left-0 h-[1.5px] w-24 rounded-full bg-gradient-to-r from-transparent via-[#60a5fa]/65 to-transparent"
        style={{ animationDelay: "-0.85s", animationDuration: "1.7s" }}
      />

      {/* Asphalt Road Track & Moving Dashed Lane Line */}
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-b from-slate-600 via-slate-700 to-slate-900 ${
          showcase ? "h-10 sm:h-11" : "h-7"
        }`}
      >
        <div className="veyro-road-curb absolute inset-x-0 top-0 h-[2px] w-[200%]" />
        <div
          className={`veyro-road-dashes absolute inset-x-0 h-[2.5px] w-[200%] opacity-90 ${
            showcase ? "bottom-4" : "bottom-2.5"
          }`}
        />
      </div>

      {/* Centered Illustrated VEYRO Character Car Driving Smoothly */}
      <div
        className={`relative z-10 flex h-full w-full items-end justify-center ${
          showcase ? "pb-[14px]" : "pb-[9px]"
        }`}
      >
        {/* Contact Shadow on Road */}
        <div
          className={`veyro-shadow-cruise pointer-events-none absolute rounded-full bg-slate-950/60 blur-[3px] ${
            showcase ? "bottom-[10px] h-3 w-48 sm:w-56" : "bottom-[6px] h-2.5 w-36"
          }`}
        />

        <svg
          viewBox="0 0 184 74"
          className={`veyro-car-cruise overflow-visible drop-shadow-[0_4px_8px_rgba(15,23,42,0.2)] ${
            showcase
              ? "h-[98px] w-[244px] sm:h-[114px] sm:w-[284px]"
              : "h-[72px] w-[180px] sm:h-[78px] sm:w-[196px]"
          }`}
        >
          <defs>
            <linearGradient id="veyroBodyGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="70%" stopColor="#eef4ff" />
              <stop offset="100%" stopColor="#dbe7f6" />
            </linearGradient>
            <linearGradient id="veyroGlassGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1e293b" />
              <stop offset="55%" stopColor="#0f172a" />
              <stop offset="100%" stopColor="#334155" />
            </linearGradient>
            <linearGradient id="veyroBeamGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#fde047" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#fde047" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Soft Headlight Cone ahead */}
          <polygon points="165,42 198,35 198,53 165,48" fill="url(#veyroBeamGrad)" />

          {/* Cute rear motion puffs */}
          <circle cx="9" cy="52" r="2.2" fill="#cbd5e1" opacity="0.65" />
          <circle cx="2" cy="49" r="1.5" fill="#cbd5e1" opacity="0.45" />

          {/* Roof Sensor / Sport Spoiler accent */}
          <path d="M40 20 L31 16 L36 22 Z" fill="#007bff" />

          {/* Main Stylized Car Body */}
          <path
            d="M22 48 C18 48 16 45 17 40 L21 31 C24 23 36 16 55 15 L98 15 C115 15 128 22 138 30 L158 34 C166 36 169 40 169 47 C169 51 166 54 160 54 L26 54 C21 54 20 51 22 48 Z"
            fill="url(#veyroBodyGrad)"
            stroke="#bfdbfe"
            strokeWidth="1.2"
          />

          {/* Signature VEYRO Blue Lower Trim Accent */}
          <path
            d="M23 48 L161 48 C164 48 166 50 165 52 L24 52 C22 52 21 50 23 48 Z"
            fill="#007bff"
          />

          {/* Tinted Side Windows */}
          <path
            d="M42 29 C45 22 53 19 64 19 L84 19 L84 31 L42 31 Z"
            fill="url(#veyroGlassGrad)"
          />
          <path
            d="M89 19 L104 19 C114 19 124 24 131 31 L89 31 Z"
            fill="url(#veyroGlassGrad)"
          />
          {/* Window Gloss Highlight */}
          <path
            d="M95 21 L104 21 L98 29 L91 29 Z"
            fill="#60a5fa"
            opacity="0.28"
          />

          {/* Side Mirror & Door Handles */}
          <rect x="115" y="30" width="7" height="4.5" rx="2" fill="#007bff" />
          <rect x="64" y="36" width="8" height="2.2" rx="1" fill="#64748b" />
          <rect x="97" y="36" width="8" height="2.2" rx="1" fill="#64748b" />

          {/* Glowing LED Headlight & Tail Light */}
          <path
            d="M158 37 C163 38 167 40 167 44 L157 44 C155 41 156 38 158 37 Z"
            fill="#fef08a"
            stroke="#facc15"
            strokeWidth="0.8"
          />
          <path
            d="M19 36 L25 36 L24 42 L17 42 Z"
            fill="#ef4444"
          />

          {/* Wheel Well Arches */}
          <path d="M31 55 A16 16 0 0 1 63 55 Z" fill="#0f172a" />
          <path d="M115 55 A16 16 0 0 1 147 55 Z" fill="#0f172a" />

          {/* Two Smoothly Spinning Alloy Wheels */}
          <SpinningWheel cx={47} cy={55} />
          <SpinningWheel cx={131} cy={55} />
        </svg>
      </div>
    </div>
  );
}
