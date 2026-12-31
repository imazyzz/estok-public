"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { CONDITIONS, CONDITION_LABELS, EXTRA_COST_LABELS, EXTRA_COST_TYPES, KINDS, KIND_LABELS, type Kind } from "@/features/stock/constants";
import { createStockItemAction, type FormState } from "./actions";

const initial: FormState = { ok: false, errors: {}, values: {} };
const input = "mt-1 block w-full min-h-11 rounded-lg border border-border-strong bg-surface-raised px-3 py-2 text-base";

function Field({ name, label, error, children }: { name: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={name} className="text-sm font-medium">{label}</label>
      {children}
      {error && <p id={`${name}-error`} className="mt-1 text-sm text-danger">{error}</p>}
    </div>
  );
}

export function StockForm({ today }: { today: string }) {
  const [kind, setKind] = useState<Kind>("serialized");
  const [state, action, pending] = useActionState(async (prev: FormState, data: FormData) => {
    const next = await createStockItemAction(prev, data);
    if (next.ok) setKind("serialized"); // o reset do formulário volta o rádio ao padrão; o estado segue junto
    return next;
  }, initial);
  const { errors, values } = state;
  const formRef = useRef<HTMLFormElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);

  // Leva o foco ao primeiro erro (ou ao aviso de sucesso/falha) depois de cada envio.
  useEffect(() => {
    if (state === initial) return;
    const invalid = formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]");
    (invalid ?? messageRef.current)?.focus();
  }, [state]);

  const props = (name: string, extra: Record<string, unknown> = {}) => ({
    id: name, name, className: input, defaultValue: values[name] ?? "",
    "aria-invalid": errors[name] ? true : undefined, "aria-describedby": [errors[name] && `${name}-error`, (name === "imei" || name === "serialNumber") && "identifiers-hint"].filter(Boolean).join(" ") || undefined, ...extra,
  });

  return (
    <form ref={formRef} action={action} className="flex flex-col gap-4" aria-busy={pending} noValidate>
      <div ref={messageRef} tabIndex={-1} role={errors.form ? "alert" : "status"} className="empty:hidden">
        {state.ok && <p className="rounded-lg bg-success-tint p-3 text-success">Item cadastrado.</p>}
        {errors.form && <p className="text-danger">{errors.form}</p>}
      </div>
      <fieldset className="flex flex-wrap gap-x-4">
        <legend className="text-sm font-medium">Tipo</legend>
        {KINDS.map((k) => (
          <label key={k} className="flex min-h-11 items-center gap-2">
            <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} /> {KIND_LABELS[k]}
          </label>
        ))}
      </fieldset>
      <Field name="description" label="Descrição" error={errors.description}><input {...props("description")} maxLength={120} required /></Field>
      <Field name="category" label="Categoria" error={errors.category}><input {...props("category")} maxLength={60} required /></Field>
      <Field name="condition" label="Condição" error={errors.condition}>
        <select {...props("condition", { defaultValue: values.condition ?? "used" })}>
          {CONDITIONS.map((c) => <option key={c} value={c}>{CONDITION_LABELS[c]}</option>)}
        </select>
      </Field>
      {kind === "serialized" ? (
        <>
          <Field name="imei" label="IMEI (15 dígitos)" error={errors.imei}><input {...props("imei", { inputMode: "numeric", autoComplete: "off" })} /></Field>
          <Field name="serialNumber" label="S/N" error={errors.serialNumber}><input {...props("serialNumber", { autoComplete: "off" })} /></Field>
          <p id="identifiers-hint" className="text-sm text-ink-muted">Informe o IMEI, o S/N ou ambos.</p>
        </>
      ) : (
        <Field name="quantity" label="Quantidade" error={errors.quantity}><input {...props("quantity", { inputMode: "numeric", defaultValue: values.quantity ?? "1" })} required /></Field>
      )}
      <Field name="acquisitionCost" label={kind === "quantity" ? "Custo unitário (R$)" : "Custo de aquisição (R$)"} error={errors.acquisitionCost}>
        <input {...props("acquisitionCost", { inputMode: "decimal", placeholder: "0,00" })} required />
      </Field>
      <Field name="intendedPrice" label="Preço de venda pretendido (R$)" error={errors.intendedPrice}>
        <input {...props("intendedPrice", { inputMode: "decimal", placeholder: "0,00" })} required />
      </Field>
      <fieldset className="grid min-w-0 grid-cols-[repeat(2,minmax(0,1fr))] gap-3">
        <legend className="text-sm font-medium">Custos extras (R$, opcional)</legend>
        {EXTRA_COST_TYPES.map((t) => (
          <Field key={t} name={t} label={EXTRA_COST_LABELS[t]} error={errors[t]}><input {...props(t, { inputMode: "decimal", placeholder: "0,00" })} /></Field>
        ))}
      </fieldset>
      <Field name="supplier" label="Fornecedor / procedência" error={errors.supplier}><input {...props("supplier")} maxLength={120} required /></Field>
      <Field name="enteredOn" label="Data de entrada" error={errors.enteredOn}>
        <input {...props("enteredOn", { type: "date", max: today, defaultValue: values.enteredOn ?? today })} required />
      </Field>
      <button type="submit" aria-disabled={pending} onClick={(e) => pending && e.preventDefault()} className="min-h-12 rounded-lg bg-brand px-4 font-medium text-on-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring aria-disabled:opacity-60">
        {pending ? "Salvando…" : "Cadastrar item"}
      </button>
    </form>
  );
}
