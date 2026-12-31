"use client";

// Mostra só texto fixo: a mensagem do erro pode conter detalhes do servidor.
export default function ClientsError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4 md:max-w-2xl">
      <h1 className="text-2xl font-semibold">Clientes</h1>
      <p role="alert">Não foi possível carregar os clientes.</p>
      <button type="button" onClick={reset} className="min-h-11 w-fit rounded-lg bg-brand px-4 font-medium text-on-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring">
        Tentar de novo
      </button>
    </main>
  );
}
