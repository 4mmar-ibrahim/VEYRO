import Image from "next/image";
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
  const dimension = { sm: 28, md: 36, lg: 88 }[size];
  return (
    <span className={cn("inline-flex items-center gap-2", size === "lg" && "flex-col text-center", className)}>
      <Image src="/icons/icon.svg" alt="" width={dimension} height={dimension} className="shrink-0" />
      <span>
        <span className={cn("font-black italic leading-none tracking-tight text-[#0A2540] dark:text-white",
          { sm: "text-lg", md: "text-xl", lg: "text-4xl" }[size])}>
          <span className="text-[var(--brand-primary)]">V</span>EYRO
        </span>
        {showTagline && <span className="mt-1.5 block text-xs font-semibold text-[var(--text-secondary)]">{tagline}</span>}
      </span>
    </span>
  );
}
