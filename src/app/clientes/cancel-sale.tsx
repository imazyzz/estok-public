"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { cancelSaleAction, type CancelState } from "../vendas/cancel-action";

const initial: CancelState = { ok: false };
const button = "min-h-11 rounded-lg px-4 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring aria-disabled:opacity-60";

/**
 * Cancelar em dois passos: o primeiro só abre a confirmação, o segundo envia o id da venda.
 * `label` distingue o botão entre várias vendas (leitor de tela). O foco acompanha a troca: pergunta ao abrir,
 * botão de origem ao voltar e título do histórico quando a venda cancelada some da lista.
 */
export function CancelSale({ saleId, label, hasTradeIn = false }: { saleId: string; label: string; hasTradeIn?: boolean }) {
  const [state, action, pending] = useActionState(cancelSaleAction, initial);
  const [confirming, setConfirming] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const questionRef = useRef<HTMLParagraphElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const moved = useRef(false); // não rouba o foco na primeira renderização
  const done = useRef(false);
  const questionId = useId();

  useEffect(() => { done.current = state.ok; }, [state.ok]);

  useEffect(() => {
    if (state.error) errorRef.current?.focus();
  }, [state]);

  useEffect(() => {
    if (!moved.current) { moved.current = true; return; }
    (confirming ? questionRef : openRef).current?.focus();
  }, [confirming]);

  // Sucesso: o pai remove este componente; sem isso o foco cairia no <body>.
  useEffect(() => () => { if (done.current) document.getElementById("historico")?.focus(); }, []);

  if (!confirming) {
    return <button ref={openRef} type="button" onClick={() => setConfirming(true)} aria-label={`Cancelar venda de ${label}`} className={`${button} mt-2 border border-border-strong`}>Cancelar venda</button>;
  }
  return (
    <form action={action} aria-busy={pending} role="group" aria-labelledby={questionId} className="mt-2 flex flex-col gap-2 rounded-lg border border-danger p-3">
      <input type="hidden" name="saleId" value={saleId} />
      <p role="status" className="sr-only">{pending ? "Cancelando…" : ""}</p>
      <p id={questionId} ref={questionRef} tabIndex={-1} className="text-sm font-medium">Cancelar esta venda? Os itens voltam ao estoque. Não dá para desfazer.
        {hasTradeIn && " O item recebido em troca continua no estoque: decida manualmente o que fazer com ele."}</p>
      {state.error && <p ref={errorRef} tabIndex={-1} role="alert" className="text-sm text-danger">{state.error}</p>}
      <div className="flex gap-2">
        <button type="submit" aria-disabled={pending} onClick={(e) => pending && e.preventDefault()} className={`${button} bg-danger text-surface-raised`}>
          {pending ? "Cancelando…" : "Sim, cancelar venda"}
        </button>
        <button type="button" aria-disabled={pending} onClick={() => !pending && setConfirming(false)} className={`${button} border border-border-strong`}>Voltar</button>
      </div>
    </form>
  );
}
