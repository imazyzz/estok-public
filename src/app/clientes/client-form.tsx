"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { createClientAction, type FormState } from "./actions";

const initial: FormState = { ok: false, errors: {}, values: {} };
const input = "mt-1 block w-full min-h-11 rounded-lg border border-border-strong bg-surface-raised px-3 py-2 text-base";
const hints: Record<string, string> = { phone: "phone-hint", cpf: "cpf-hint" };

function Field({ name, label, error, hint, children }: { name: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={name} className="text-sm font-medium">{label}</label>
      {children}
      {hint && <p id={hints[name]} className="mt-1 text-sm text-ink-muted">{hint}</p>}
      {error && <p id={`${name}-error`} className="mt-1 text-sm text-danger">{error}</p>}
    </div>
  );
}

/** `fromSale`: veio de /vendas/nova; após cadastrar, oferece voltar à venda com o cliente escolhido. */
export function ClientForm({ fromSale = false }: { fromSale?: boolean }) {
  const [state, action, pending] = useActionState(createClientAction, initial);
  const { errors, values } = state;
  const formRef = useRef<HTMLFormElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);

  // Leva o foco ao primeiro erro (ou ao aviso de sucesso/falha) depois de cada envio.
  useEffect(() => {
    if (state === initial) return;
    (formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]") ?? messageRef.current)?.focus();
  }, [state]);

  const props = (name: string, extra: Record<string, unknown> = {}) => ({
    id: name, name, className: input, defaultValue: values[name] ?? "",
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": [errors[name] && `${name}-error`, hints[name]].filter(Boolean).join(" ") || undefined, ...extra,
  });

  return (
    <form ref={formRef} action={action} className="flex flex-col gap-4" aria-busy={pending} noValidate>
      <p role="status" className="sr-only">{pending ? "Salvando…" : ""}</p>
      <div ref={messageRef} tabIndex={-1} role={errors.form ? "alert" : "status"} className="empty:hidden">
        {state.ok && (
          <p className="rounded-lg bg-success-tint p-3 text-success">
            Cliente cadastrado.{fromSale && state.id && <> <Link href={`/vendas/nova?cliente=${state.id}`} className="underline">Voltar à venda com este cliente</Link></>}
          </p>
        )}
        {errors.form && <p className="text-danger">{errors.form}</p>}
      </div>
      <Field name="name" label="Nome" error={errors.name}>
        <input {...props("name", { autoComplete: "off", maxLength: 120, required: true })} />
      </Field>
      <Field name="phone" label="Telefone" error={errors.phone} hint="Com DDD. Ex.: (85) 98765-4321.">
        <input {...props("phone", { type: "tel", inputMode: "tel", autoComplete: "off", maxLength: 20, required: true })} />
      </Field>
      <Field name="cpf" label="CPF (opcional)" error={errors.cpf} hint="Só se o cliente quiser informar.">
        <input {...props("cpf", { inputMode: "numeric", autoComplete: "off", maxLength: 14 })} />
      </Field>
      <button type="submit" aria-disabled={pending} onClick={(e) => pending && e.preventDefault()} className="min-h-12 rounded-lg bg-brand px-4 font-medium text-on-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring aria-disabled:opacity-60">
        {pending ? "Salvando…" : "Cadastrar cliente"}
      </button>
    </form>
  );
}
