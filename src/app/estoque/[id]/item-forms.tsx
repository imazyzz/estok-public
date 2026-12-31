"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { EXTRA_COST_LABELS, EXTRA_COST_TYPES, STATUS_LABELS, type Status } from "@/features/stock/constants";
import { addCostAction, changeStatusAction, removeCostAction, type ItemFormState } from "./actions";

const initial: ItemFormState = { ok: false, errors: {} };
const input = "mt-1 block w-full min-h-11 rounded-lg border border-border-strong bg-surface-raised px-3 py-2 text-base";
const submit = "min-h-11 rounded-lg bg-brand px-4 font-medium text-on-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring aria-disabled:opacity-60";

const ghost = "min-h-11 rounded-lg border border-border-strong px-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring aria-disabled:opacity-60";

// Leva o foco ao primeiro erro (ou ao aviso) depois de cada envio.
function useFocusResult(state: ItemFormState) {
  const formRef = useRef<HTMLFormElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state === initial) return;
    (formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]") ?? messageRef.current)?.focus();
  }, [state]);
  return { formRef, messageRef };
}

function Message({ state, ok, messageRef }: { state: ItemFormState; ok: string; messageRef: React.Ref<HTMLDivElement> }) {
  return (
    <div ref={messageRef} tabIndex={-1} role={state.errors.form ? "alert" : "status"} className="empty:hidden">
      {state.ok && <p className="rounded-lg bg-success-tint p-3 text-success">{ok}</p>}
      {state.errors.form && <p className="text-danger">{state.errors.form}</p>}
    </div>
  );
}

export function AddCostForm({ itemId }: { itemId: string }) {
  const [state, action, pending] = useActionState(addCostAction, initial);
  const error = state.errors.amount ?? state.errors.type;
  const { formRef, messageRef } = useFocusResult(state);
  return (
    <form ref={formRef} action={action} aria-busy={pending} noValidate className="flex flex-col gap-3">
      <input type="hidden" name="itemId" value={itemId} />
      <Message state={state} ok="Custo adicionado." messageRef={messageRef} />
      <div>
        <label htmlFor="type" className="text-sm font-medium">Tipo</label>
        <select id="type" name="type" defaultValue="freight" className={input}>
          {EXTRA_COST_TYPES.map((t) => <option key={t} value={t}>{EXTRA_COST_LABELS[t]}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="amount" className="text-sm font-medium">Valor (R$)</label>
        <input id="amount" name="amount" inputMode="decimal" required placeholder="0,00" className={input}
          aria-invalid={error ? true : undefined} aria-describedby={error ? "amount-error" : undefined} />
        {error && <p id="amount-error" className="mt-1 text-sm text-danger">{error}</p>}
      </div>
      <button type="submit" aria-disabled={pending} onClick={(e) => pending && e.preventDefault()} className={submit}>{pending ? "Salvando…" : "Adicionar custo"}</button>
    </form>
  );
}

export function StatusForm({ itemId, current, options }: { itemId: string; current: Status; options: readonly Status[] }) {
  const [state, action, pending] = useActionState(changeStatusAction, initial);
  const { formRef, messageRef } = useFocusResult(state);
  return (
    <form ref={formRef} action={action} aria-busy={pending} noValidate className="flex flex-col gap-3">
      <input type="hidden" name="itemId" value={itemId} />
      <Message state={state} ok="Status atualizado." messageRef={messageRef} />
      <div>
        <label htmlFor="status" className="text-sm font-medium">Status</label>
        <select id="status" name="status" defaultValue={current} className={input}>
          {options.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
        </select>
      </div>
      <button type="submit" aria-disabled={pending} onClick={(e) => pending && e.preventDefault()} className={submit}>{pending ? "Salvando…" : "Alterar status"}</button>
    </form>
  );
}

/** Remove um custo extra depois de confirmar; só aparece em item não vendido. */
export function RemoveCostForm({ itemId, costId, label }: { itemId: string; costId: string; label: string }) {
  const [state, action, pending] = useActionState(removeCostAction, initial);
  const [confirming, setConfirming] = useState(false);
  const { formRef, messageRef } = useFocusResult(state);
  const askRef = useRef<HTMLParagraphElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  if (!confirming && !state.errors.form) {
    return (
      <button ref={openRef} type="button" aria-label={`Remover custo: ${label}`} className={ghost}
        onClick={() => { setConfirming(true); setTimeout(() => askRef.current?.focus()); }}>Remover</button>
    );
  }
  return (
    <form ref={formRef} action={action} aria-busy={pending} noValidate className="flex basis-full flex-col gap-2 rounded-lg border border-danger p-3">
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name="costId" value={costId} />
      <p ref={askRef} tabIndex={-1} className="font-medium">Remover {label}? O custo total do item diminui. Não dá para desfazer.</p>
      <Message state={state} ok="Custo removido." messageRef={messageRef} />
      <div className="flex gap-2">
        <button type="submit" aria-disabled={pending} onClick={(e) => pending && e.preventDefault()} className={submit}>{pending ? "Removendo…" : "Sim, remover"}</button>
        <button type="button" aria-disabled={pending} onClick={() => { if (pending) return; setConfirming(false); setTimeout(() => openRef.current?.focus()); }} className={ghost}>Voltar</button>
      </div>
    </form>
  );
}
