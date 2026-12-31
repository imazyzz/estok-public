import { cn } from "@/lib/utils";

/** Marca do Estok: pilha de prateleiras. Cores vêm dos tokens, então acompanha o tema; `tone="reverse"` é para fundo `brand`. */
export function LogoMark({ className, tone = "default" }: { className?: string; tone?: "default" | "reverse" }) {
  const reverse = tone === "reverse";
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={cn("size-8 shrink-0", className)}>
      <rect width="64" height="64" rx="14" fill={reverse ? "var(--on-brand)" : "var(--brand)"} />
      <rect x="14" y="16" width="24" height="8" rx="2" fill="var(--accent)" />
      <rect x="14" y="28" width="36" height="8" rx="2" fill={reverse ? "var(--brand)" : "var(--on-brand)"} />
      <rect x="14" y="40" width="28" height="8" rx="2" fill={reverse ? "var(--brand)" : "var(--on-brand)"} />
    </svg>
  );
}

export function Logo({ className, tone = "default" }: { className?: string; tone?: "default" | "reverse" }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark tone={tone} />
      <span className="text-2xl font-bold tracking-tight">estok</span>
    </span>
  );
}
