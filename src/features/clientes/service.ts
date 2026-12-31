import "server-only";
import { asc, eq, ilike, or } from "drizzle-orm";
import { getDb } from "@/db";
import { clients } from "@/db/schema";
import { fieldErrors } from "@/features/stock/schema";
import { logger } from "@/lib/logger";
import { cpfHash, decryptCpf, encryptCpf } from "./cpf-crypto";
import { clientIdSchema, createClientSchema, searchPatterns, searchQuerySchema } from "./schema";
import { maskCpf } from "./validators";

// O CPF completo nunca sai do service: a UI recebe só a versão mascarada.
export type ClientView = { id: string; name: string; phone: string; cpfMasked: string | null; createdAt: Date };

export type CreateResult = { ok: true; id: string } | { ok: false; errors: Record<string, string> };

const LIST_LIMIT = 100;
const UNIQUE_VIOLATION = "23505";

type PgCause = { code?: string; constraint?: string };
// Drizzle embrulha o erro do `pg` em `cause`.
const pgCause = (error: unknown): PgCause | undefined => (error as { cause?: PgCause })?.cause ?? (error as PgCause);

export async function createClient(input: unknown): Promise<CreateResult> {
  const parsed = createClientSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: fieldErrors(parsed.error) };
  const { name, phone, cpf } = parsed.data;
  try {
    const [row] = await getDb().insert(clients).values({ name, phone, cpfEncrypted: cpf ? encryptCpf(cpf) : null, cpfHash: cpf ? cpfHash(cpf) : null }).returning({ id: clients.id });
    return { ok: true, id: row.id };
  } catch (error) {
    const cause = pgCause(error);
    if (cause?.code === UNIQUE_VIOLATION && cause.constraint === "clients_cpf_hash_unique") return { ok: false, errors: { cpf: "CPF já cadastrado." } };
    // Só código e constraint: a mensagem do driver pode citar o valor (CPF) da linha.
    logger.error({ code: cause?.code, constraint: cause?.constraint }, "Failed to create client");
    throw error;
  }
}

const columns = { id: clients.id, name: clients.name, phone: clients.phone, cpf: clients.cpfEncrypted, createdAt: clients.createdAt };
// `cpf` aqui é o texto cifrado; falha ao decifrar (chave errada) não derruba a listagem inteira.
const UNREADABLE_CPF = "***.***.***-**";
function maskStored(id: string, encrypted: string | null): string | null {
  if (!encrypted) return null;
  try {
    return maskCpf(decryptCpf(encrypted));
  } catch {
    logger.error({ clientId: id }, "Failed to decrypt client CPF");
    return UNREADABLE_CPF;
  }
}
const toView = ({ cpf, ...rest }: { id: string; name: string; phone: string; cpf: string | null; createdAt: Date }): ClientView => ({
  ...rest, cpfMasked: maskStored(rest.id, cpf),
});

/** Busca por trecho do nome ou do telefone (sem diferenciar maiúsculas, mas com acento); vazio lista tudo, até 100. */
export async function searchClients(query: string | undefined): Promise<ClientView[]> {
  const parsed = searchQuerySchema.safeParse(query ?? "");
  if (!parsed.success) return [];
  const { name, phone } = searchPatterns(parsed.data);
  const where = parsed.data ? or(ilike(clients.name, name), phone ? ilike(clients.phone, phone) : undefined) : undefined;
  const rows = await getDb().select(columns).from(clients).where(where).orderBy(asc(clients.name), asc(clients.id)).limit(LIST_LIMIT);
  return rows.map(toView);
}

/** Cliente por id; id malformado ou inexistente -> null. */
export async function getClient(id: string): Promise<ClientView | null> {
  if (!clientIdSchema.safeParse(id).success) return null;
  const [row] = await getDb().select(columns).from(clients).where(eq(clients.id, id)).limit(1);
  return row ? toView(row) : null;
}
