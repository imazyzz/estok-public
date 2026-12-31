"use client";

import { useActionState, useEffect, useRef } from "react";
import type { AuthFormState } from "./actions";

const initial: AuthFormState = { errors: {}, email: "" };
const input = "mt-1.5 block w-full min-h-12 rounded-lg border border-border-strong bg-surface-raised px-3 py-2 text-base";

type Props = {
  action: (prev: AuthFormState, formData: FormData) => Promise<AuthFormState>;
  submitLabel: string;
  newPassword?: boolean;
};

export function AuthForm({ action, submitLabel, newPassword }: Props) {
  const [state, formAction, pending] = useActionState(action, initial);
  const formRef = useRef<HTMLFormElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);
  const { errors } = state;

  // Leva o foco ao primeiro erro (ou ao aviso geral) depois de cada envio.
  useEffect(() => {
    if (state === initial) return;
    (formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]") ?? messageRef.current)?.focus();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-5" aria-busy={pending} noValidate>
      <p role="status" className="sr-only">{pending ? "Enviando…" : ""}</p>
      <div ref={messageRef} tabIndex={-1} role="alert" className="empty:hidden">
        {errors.form && <p className="rounded-lg bg-danger-tint p-3 text-danger">{errors.form}</p>}
      </div>
      <div>
        <label htmlFor="email" className="block text-sm font-semibold">E-mail</label>
        <input id="email" name="email" type="email" defaultValue={state.email} autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={254}
          aria-invalid={errors.email ? true : undefined} aria-describedby={errors.email ? "email-error" : undefined} className={input} />
        {errors.email && <p id="email-error" className="mt-1 text-sm text-danger">{errors.email}</p>}
      </div>
      <div>
        <label htmlFor="password" className="block text-sm font-semibold">Senha</label>
        <input id="password" name="password" type="password" autoComplete={newPassword ? "new-password" : "current-password"} required maxLength={128}
          aria-invalid={errors.password ? true : undefined} aria-describedby={[errors.password && "password-error", newPassword && "password-hint"].filter(Boolean).join(" ") || undefined} className={input} />
        {newPassword && <p id="password-hint" className="mt-1 text-sm text-ink-muted">Mínimo de 10 caracteres.</p>}
        {errors.password && <p id="password-error" className="mt-1 text-sm text-danger">{errors.password}</p>}
      </div>
      {newPassword && (
        <div>
          <label htmlFor="confirmPassword" className="block text-sm font-semibold">Confirmar senha</label>
          <input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required maxLength={128}
            aria-invalid={errors.confirmPassword ? true : undefined} aria-describedby={errors.confirmPassword ? "confirmPassword-error" : undefined} className={input} />
          {errors.confirmPassword && <p id="confirmPassword-error" className="mt-1 text-sm text-danger">{errors.confirmPassword}</p>}
        </div>
      )}
      <button type="submit" aria-disabled={pending} onClick={(e) => pending && e.preventDefault()}
        className="min-h-12 rounded-lg bg-brand px-4 font-semibold text-on-brand transition-colors hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring aria-disabled:opacity-60">
        {pending ? "Aguarde…" : submitLabel}
      </button>
    </form>
  );
}
