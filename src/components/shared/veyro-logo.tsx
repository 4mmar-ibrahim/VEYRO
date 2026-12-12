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
  const dimension = { sm: 40, md: 54, lg: 148 }[size];
  return (
    <span className={cn("inline-flex items-center gap-2", size === "lg" && "flex-col text-center", className)}>
      <Image src="/icons/veyro-brand.webp" alt="VEYRO" width={dimension} height={dimension}
        className="aspect-square shrink-0 rounded-lg bg-white object-contain p-0.5" />
      {showTagline && <span className="text-xs font-semibold text-[var(--text-secondary)]">{tagline}</span>}
    </span>
  );
}
