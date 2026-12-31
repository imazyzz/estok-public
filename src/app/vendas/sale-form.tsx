"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import { CONDITION_LABELS, CONDITIONS, type Condition } from "@/features/stock/constants";
import type { StockItemView } from "@/features/stock/service";
import { saleTotalCents, sumCents } from "@/features/vendas/calc";
import { MAX_PAYMENTS, PAYMENT_LABELS, PAYMENT_METHODS, MAX_INSTALLMENTS, type PaymentMethod } from "@/features/vendas/constants";
import { formatBRL, parseBRL } from "@/lib/money";
import { createSaleAction, type FormState } from "./actions";

const initial: FormState = { ok: false, errors: {}, values: {} };
const input = "mt-1 block w-full min-h-11 rounded-lg border border-border-strong bg-surface-raised px-3 py-2 text-base";
const button = "min-h-11 rounded-lg border border-border-strong px-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";
// `amount` nulo = acompanha o total (só enquanto há uma única forma).
type Pay = {
  method: PaymentMethod; installments: string; amount: string | null; fee: string;
  description: string; category: string; condition: Condition; imei: string; serialNumber: string; intended: string | null; // intended nulo = segue o valor abatido
};
const newPay = (): Pay => ({ method: "pix", installments: "1", amount: null, fee: "", description: "", category: "", condition: "used", imei: "", serialNumber: "", intended: null });
// Preço sugerido = preço pretendido × quantidade, no formato que `parseBRL` aceita.
const toInput = (cents: number) => `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, "0")}`;

// Linha escolhida: quantidade e preço da linha (total); `touched` = preço editado à mão (não segue mais a quantidade).
type Line = { qty: string; price: string; touched: boolean };
const noEnter = (e: KeyboardEvent) => { if (e.key === "Enter") e.preventDefault(); }; // Enter na busca não envia a venda
const errorClass = "text-sm text-danger";

function Field({ name, label, error, children }: { name: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={name} className="text-sm font-medium">{label}</label>
      {children}
      {error && <p id={`${name}-error`} className={`mt-1 ${errorClass}`}>{error}</p>}
    </div>
  );
}

type Props = { items: StockItemView[]; clients: { id: string; name: string }[]; defaultClientId?: string; today: string };

export function SaleForm({ items, clients, defaultClientId, today }: Props) {
  const [selected, setSelected] = useState<Record<string, Line>>({});
  const [discount, setDiscount] = useState("");
  const [pays, setPays] = useState<Pay[]>([newPay()]);
  const [term, setTerm] = useState(""); // busca de itens: só filtra a lista, não perde a seleção
  const [clientTerm, setClientTerm] = useState("");
  const [clientId, setClientId] = useState(defaultClientId ?? "");
  const [state, action, pending] = useActionState(async (prev: FormState, data: FormData) => {
    const next = await createSaleAction(prev, data);
    if (next.ok) { setSelected({}); setDiscount(""); setPays([newPay()]); } // venda gravada: limpa a seleção
    return next;
  }, initial);
  const { errors, values } = state;
  const formRef = useRef<HTMLFormElement>(null);

  // Foco no primeiro erro (campo inválido ou mensagem de erro) ou no aviso de sucesso depois de cada envio.
  useEffect(() => {
    if (state === initial) return;
    formRef.current?.querySelector<HTMLElement>("[aria-invalid=true], [data-focus]")?.focus();
  }, [state]);

  const subtotal = sumCents(Object.values(selected).map((l) => parseBRL(l.price) ?? 0));
  const total = saleTotalCents([subtotal], parseBRL(discount || "0") ?? 0);
  const shown = (i: number) => pays[i].amount ?? (pays.length === 1 && total > 0 ? toInput(total) : "");
  const paid = sumCents(pays.map((_, i) => parseBRL(shown(i)) ?? 0));
  const closed = total > 0 && paid === total;
  const setPay = (i: number, patch: Partial<Pay>) => setPays((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const remaining = (i: number) => { const c = Math.max(total - (paid - (parseBRL(shown(i)) ?? 0)), 0); return c > 0 ? toInput(c) : ""; };
  const addPay = () => setPays((rows) => [...rows.map((r, i) => (r.amount === null ? { ...r, amount: shown(i) } : r)), newPay()]); // congela o automático
  const setLine = (id: string, patch: Partial<Line>) => setSelected((s) => ({ ...s, [id]: { ...s[id], ...patch } }));
  const invalid = (name: string) => (errors[name] ? { "aria-invalid": true as const, "aria-describedby": `${name}-error` } : {});
  // Campo de texto controlado com rótulo e erro por nome (`errors` vem do servidor).
  const text = (name: string, label: string, value: string, onChange: (v: string) => void, extra: InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Field name={name} label={label} error={errors[name]}>
      <input id={name} name={name} className={input} value={value} onChange={(e) => onChange(e.target.value)} {...extra} {...invalid(name)} />
    </Field>
  );

  const needle = term.trim().toLowerCase();
  const matches = (item: StockItemView) => !needle || [item.description, item.imei, item.serialNumber].join(" ").toLowerCase().includes(needle);
  const visible = items.filter((item) => matches(item) || item.id in selected).length;
  const clientNeedle = clientTerm.trim().toLowerCase();
  const clientOptions = clients.filter((c) => !clientNeedle || c.name.toLowerCase().includes(clientNeedle) || c.id === clientId);

  return (
    <form ref={formRef} action={action} className="flex flex-col gap-4" aria-busy={pending}>
      {state.ok && <p role="status" tabIndex={-1} data-focus className="rounded-lg bg-success-tint p-3 text-success">Venda registrada.</p>}
      {errors.form && <p role="alert" tabIndex={-1} data-focus className="text-danger">{errors.form}</p>}

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Itens em estoque</legend>
        <label htmlFor="itemSearch" className="sr-only">Buscar item por nome, IMEI ou S/N</label>
        <input id="itemSearch" type="search" className={input} value={term} onChange={(e) => setTerm(e.target.value)} onKeyDown={noEnter}
          maxLength={40} placeholder="Buscar nome, IMEI ou S/N" autoComplete="off" />
        {items.length === 0 && <p className="text-ink-muted">Estoque sem itens disponíveis. <Link href="/estoque" className="underline">Ver estoque</Link></p>}
        {items.length > 0 && visible === 0 && (
          <p className="text-ink-muted">Nada encontrado na busca “{term.trim()}”. <button type="button" className="min-h-11 underline" onClick={() => setTerm("")}>Limpar busca</button></p>
        )}
        {items.map((item) => {
          const line = selected[item.id];
          const checked = line !== undefined;
          const whole = item.intendedPriceCents * item.quantity;
          const lot = item.kind === "quantity";
          return (
            <div key={item.id} hidden={!matches(item) && !checked} className="rounded-lg border border-border p-3">
              <label className="flex min-h-11 items-start gap-3">
                <input type="checkbox" name={`item_${item.id}`} value="on" checked={checked} className="mt-1 size-5"
                  onChange={(e) => setSelected((s) => (e.target.checked ? { ...s, [item.id]: { qty: String(item.quantity), price: toInput(whole), touched: false } } : Object.fromEntries(Object.entries(s).filter(([id]) => id !== item.id))))} />
                <span>
                  <span className="block font-medium">{item.description}{lot && ` · ${item.quantity} un. em estoque`}</span>
                  {item.imei && <span className="block font-mono text-sm">IMEI {item.imei}</span>}
                  {item.serialNumber && <span className="block font-mono text-sm">S/N {item.serialNumber}</span>}
                </span>
              </label>
              {checked && lot && (
                <Field name={`qty_${item.id}`} label={`Quantidade (1 a ${item.quantity})`} error={errors[`qty_${item.id}`]}>
                  <input id={`qty_${item.id}`} name={`qty_${item.id}`} className={input} inputMode="numeric" value={line.qty}
                    onChange={(e) => {
                      const n = /^\d{1,5}$/.test(e.target.value) ? Number(e.target.value) : 0;
                      setLine(item.id, { qty: e.target.value, ...(!line.touched && n >= 1 && { price: toInput(item.intendedPriceCents * n) }) });
                    }} {...invalid(`qty_${item.id}`)} />
                </Field>
              )}
              {checked && (
                <Field name={`price_${item.id}`} label={lot ? "Preço da linha (R$)" : "Preço da venda (R$)"} error={errors[`price_${item.id}`]}>
                  <input id={`price_${item.id}`} name={`price_${item.id}`} className={input} inputMode="decimal" placeholder="0,00" value={line.price}
                    onChange={(e) => setLine(item.id, { price: e.target.value, touched: true })} {...invalid(`price_${item.id}`)} />
                </Field>
              )}
            </div>
          );
        })}
        {errors.items && <p id="items-error" role="alert" tabIndex={-1} data-focus className={errorClass}>{errors.items}</p>}
      </fieldset>

      <div>
        <label htmlFor="clientSearch" className="text-sm font-medium">Cliente</label>
        <input id="clientSearch" type="search" className={input} value={clientTerm} onChange={(e) => setClientTerm(e.target.value)} onKeyDown={noEnter}
          maxLength={40} placeholder="Filtrar clientes por nome" autoComplete="off" aria-describedby="clientId-count" />
        <p id="clientId-count" className="sr-only">{clientNeedle ? `${clientOptions.length} opções` : ""}</p>
        <select id="clientId" name="clientId" aria-label="Escolher cliente" className={input} value={clientId} onChange={(e) => setClientId(e.target.value)} {...invalid("clientId")}>
          <option value="">Consumidor não identificado</option>
          {clientOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {errors.clientId && <p id="clientId-error" className={`mt-1 ${errorClass}`}>{errors.clientId}</p>}
        <Link href="/clientes?voltar=venda#novo" className="mt-1 inline-flex min-h-11 items-center underline">Cadastrar cliente</Link>
      </div>
      <Field name="soldOn" label="Data da venda" error={errors.soldOn}>
        <input id="soldOn" name="soldOn" type="date" max={today} defaultValue={values.soldOn ?? today} className={input} required {...invalid("soldOn")} />
      </Field>
      <Field name="warrantyDays" label="Garantia (dias)" error={errors.warrantyDays}>
        <input id="warrantyDays" name="warrantyDays" inputMode="numeric" defaultValue={values.warrantyDays ?? "0"} className={input} {...invalid("warrantyDays")} />
      </Field>
      <Field name="discount" label="Desconto (R$, opcional)" error={errors.discount}>
        <input id="discount" name="discount" inputMode="decimal" placeholder="0,00" value={discount} onChange={(e) => setDiscount(e.target.value)} className={input} {...invalid("discount")} />
      </Field>

      <fieldset className="flex flex-col gap-3" aria-describedby={errors.payments ? "payments-error" : undefined}>
        <legend className="text-sm font-medium">Pagamento</legend>
        {pays.map((p, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-lg border border-border p-3">
            <Field name={`payMethod_${i}`} label={`Forma ${i + 1}`} error={errors[`payMethod_${i}`]}>
              <select id={`payMethod_${i}`} name={`payMethod_${i}`} className={input} value={p.method} onChange={(e) => setPay(i, { method: e.target.value as PaymentMethod })} {...invalid(`payMethod_${i}`)}>
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_LABELS[m]}</option>)}
              </select>
            </Field>
            {p.method === "credit" && text(`payInstallments_${i}`, "Parcelas", p.installments, (installments) => setPay(i, { installments }), { inputMode: "numeric", maxLength: 2 })}
            {(p.method === "credit" || p.method === "debit") && text(`payFee_${i}`, "Taxa do cartão (%, opcional)", p.fee, (fee) => setPay(i, { fee }), { inputMode: "decimal", placeholder: "0" })}
            {text(`payAmount_${i}`, p.method === "trade_in" ? "Valor abatido (R$)" : "Valor (R$)", shown(i), (amount) => setPay(i, { amount }), { inputMode: "decimal", placeholder: "0,00" })}
            <button type="button" className={button} onClick={() => setPay(i, { amount: remaining(i) })}>Usar restante na forma {i + 1}</button>
            {p.method === "trade_in" && (
              <fieldset className="flex flex-col gap-2">
                <legend className="text-sm font-medium">Item recebido (entra no estoque)</legend>
                {text(`payTradeDescription_${i}`, "Descrição", p.description, (description) => setPay(i, { description }), { maxLength: 120 })}
                {text(`payTradeCategory_${i}`, "Categoria", p.category, (category) => setPay(i, { category }), { maxLength: 60 })}
                <Field name={`payTradeCondition_${i}`} label="Condição" error={errors[`payTradeCondition_${i}`]}>
                  <select id={`payTradeCondition_${i}`} name={`payTradeCondition_${i}`} className={input} value={p.condition} onChange={(e) => setPay(i, { condition: e.target.value as Condition })} {...invalid(`payTradeCondition_${i}`)}>
                    {CONDITIONS.map((c) => <option key={c} value={c}>{CONDITION_LABELS[c]}</option>)}
                  </select>
                </Field>
                {text(`payTradeImei_${i}`, "IMEI", p.imei, (imei) => setPay(i, { imei }), { inputMode: "numeric", autoComplete: "off" })}
                {text(`payTradeSerialNumber_${i}`, "S/N", p.serialNumber, (serialNumber) => setPay(i, { serialNumber }), { autoComplete: "off" })}
                {text(`payTradeIntendedPrice_${i}`, "Preço de venda pretendido (R$)", p.intended ?? shown(i), (intended) => setPay(i, { intended }), { inputMode: "decimal", placeholder: "0,00" })}
              </fieldset>
            )}
            {pays.length > 1 && <button type="button" className={button} onClick={() => setPays((rows) => rows.filter((_, j) => j !== i))}>Remover forma {i + 1}</button>}
          </div>
        ))}
        {pays.length < MAX_PAYMENTS && <button type="button" className={button} onClick={addPay}>Adicionar forma de pagamento</button>}
        {errors.payments && <p id="payments-error" role="alert" tabIndex={-1} data-focus className={errorClass}>{errors.payments}</p>}
        <p className="text-xs text-ink-muted">Crédito parcelado: até {MAX_INSTALLMENTS}x. Troca: o item recebido entra no estoque com custo igual ao valor abatido. A soma das formas deve fechar o total.</p>
      </fieldset>

      {/* Barra fixa no fim da tela: o resumo fica à vista junto das formas; sem aria-live (só o aviso de "fechado" é anunciado). */}
      <div className="sticky bottom-16 md:bottom-0 -mx-4 flex flex-col gap-2 border-t border-border bg-surface-raised p-3">
        <p role="status" className="sr-only">{closed ? "Pagamento fechado: a soma confere com o total." : ""}</p>
        <p aria-live="off" className="rounded-lg bg-surface-sunken p-3 text-ink">
          Total {formatBRL(total)} · Pago {formatBRL(paid)} · {closed ? "Fechado" : paid > total ? `Sobra ${formatBRL(paid - total)}` : `Falta ${formatBRL(total - paid)}`}
        </p>
        <button type="submit" aria-disabled={pending} onClick={(e) => pending && e.preventDefault()} className="min-h-12 rounded-lg bg-brand px-4 font-medium text-on-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring aria-disabled:opacity-60">
          {pending ? "Registrando…" : "Registrar venda"}
        </button>
      </div>
    </form>
  );
}
