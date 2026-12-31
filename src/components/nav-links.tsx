"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";

type Icon = (props: { className?: string }) => ReactNode;

const svg = (d: string): Icon => function NavIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={cn("size-5 shrink-0", className)}>
      <path d={d} />
    </svg>
  );
};

const LINKS: { href: string; label: string; icon: Icon }[] = [
  { href: "/", label: "Painel", icon: svg("M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z") },
  { href: "/estoque", label: "Estoque", icon: svg("M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8") },
  { href: "/clientes", label: "Clientes", icon: svg("M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 6.5M18 14.5a6.5 6.5 0 013.5 5.5") },
  { href: "/vendas", label: "Vendas", icon: svg("M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6") },
  { href: "/vendas/nova", label: "Nova venda", icon: svg("M12 5v14M5 12h14") },
];
const HIDDEN_ON = ["/login", "/cadastro"];

// O link mais específico vence: /vendas/nova marca só "Nova venda", /estoque/<id> marca "Estoque".
function activeHref(pathname: string) {
  const hits = LINKS.filter((l) => (l.href === "/" ? pathname === "/" : pathname === l.href || pathname.startsWith(`${l.href}/`)));
  return hits.sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

/** Desktop: lateral fixa com logo, menu e Sair. Celular: barra superior com logo + Sair e barra inferior com o menu. Some em login/cadastro. `logout` é o botão Sair (server action). */
export function NavLinks({ logout }: { logout: ReactNode }) {
  const pathname = usePathname();
  if (HIDDEN_ON.includes(pathname)) return null;
  const active = activeHref(pathname);
  return (
    <div data-app-nav>
      <header className="flex items-center justify-between border-b border-border bg-surface-raised px-4 py-2 md:hidden">
        <Link href="/" aria-label="Estok, ir ao painel" className="inline-flex min-h-11 items-center rounded-md"><Logo className="[&>span:last-child]:text-xl [&_svg]:size-7" /></Link>
        {logout}
      </header>
      <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface-raised pb-[env(safe-area-inset-bottom)] md:inset-y-0 md:right-auto md:flex md:w-60 md:flex-col md:border-t-0 md:border-r md:pb-4">
        <Link href="/" aria-label="Estok, ir ao painel" className="mx-4 mt-5 mb-6 hidden w-fit rounded-md md:block"><Logo /></Link>
        <ul className="grid grid-cols-5 md:flex md:flex-col md:gap-1 md:px-3">
          {LINKS.map((l) => {
            const current = l.href === active;
            return (
              <li key={l.href}>
                <Link href={l.href} aria-current={current ? "page" : undefined}
                  className={cn(
                    "flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-xs font-medium text-ink-muted transition-colors hover:text-ink",
                    "md:min-h-11 md:flex-row md:justify-start md:gap-3 md:rounded-lg md:px-3 md:text-base md:hover:bg-surface-sunken",
                    "aria-[current=page]:font-semibold aria-[current=page]:text-brand aria-[current=page]:shadow-[inset_0_2px_0_var(--brand)] md:aria-[current=page]:bg-brand-tint md:aria-[current=page]:shadow-none",
                  )}>
                  <l.icon />
                  <span>{l.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="mt-auto hidden px-3 md:block">{logout}</div>
      </nav>
    </div>
  );
}
