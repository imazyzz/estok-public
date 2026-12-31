export default function ClientsLoading() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4 md:max-w-2xl">
      <h1 className="text-2xl font-semibold">Clientes</h1>
      <p role="status" className="text-ink-muted">Carregando…</p>
    </main>
  );
}
