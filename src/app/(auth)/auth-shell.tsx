import type { ReactNode } from "react";
import { Logo } from "@/components/logo";

const POINTS = [
  "Estoque com IMEI e número de série, do custo à venda.",
  "Vendas com pagamento misto, troca e taxa de cartão.",
  "Lucro real e valor parado no painel, sem planilha.",
];

/** Layout dividido das telas de entrada: painel da marca (a partir de lg) e formulário. */
export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-dvh w-full lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <main className="mx-auto lg:order-last flex w-full max-w-md flex-col justify-center gap-8 p-6 lg:p-12">
        <Logo className="lg:hidden" />
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
          <p className="text-ink-muted">{subtitle}</p>
        </div>
        {children}
        {footer}
      </main>
      <aside aria-hidden="true" className="hidden flex-col lg:order-first justify-between bg-brand p-12 text-on-brand lg:flex">
        <Logo tone="reverse" />
        <div className="flex max-w-md flex-col gap-8">
          <h2 className="text-5xl leading-[1.05] font-bold tracking-tight text-balance">A conta fecha.</h2>
          <p className="text-lg text-on-brand/85">Estoque, clientes e lucro de quem vive de compra e venda, no celular e sem planilha.</p>
          <ul className="flex flex-col gap-3">
            {POINTS.map((p) => (
              <li key={p} className="flex gap-3">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-accent"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                <span>{p}</span>
              </li>
            ))}
          </ul>
        </div>
        <figure aria-hidden="true" className="max-w-md rounded-xl bg-surface-raised p-5 text-ink shadow-raised">
          <figcaption className="text-xs font-semibold tracking-wider text-ink-muted uppercase">Lucro bruto · exemplo</figcaption>
          <p className="mt-1 text-3xl font-bold tabular-nums text-success">+ R$ 3.265,50</p>
          <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-surface-sunken">
            <span className="w-[62%] bg-brand" /><span className="w-[6%] bg-accent" /><span className="w-[32%] bg-success" />
          </div>
          <p className="mt-2 text-xs text-ink-muted">Custo dos itens · taxas · lucro</p>
        </figure>
      </aside>
    </div>
  );
}
