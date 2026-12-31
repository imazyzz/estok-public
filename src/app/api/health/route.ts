// Liveness do container: não toca no banco, para o app subir antes das migrations.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ ok: true });
}
