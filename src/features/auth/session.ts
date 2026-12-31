import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { desc, eq, inArray, lt } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db";
import { sessions, users } from "@/db/schema";
import { logger } from "@/lib/logger";

export const SESSION_COOKIE = "giro_session";
// Expiração absoluta, sem renovação: reautentica a cada 7 dias.
export const SESSION_TTL_MS = 7 * 24 * 60 * 60_000;
const MAX_SESSIONS_PER_USER = 5;

export type CurrentUser = { id: string; email: string };

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

// Premissa: produção roda atrás de HTTPS; fora dela o cookie Secure quebraria o login em http://localhost.
export const sessionCookieOptions = (expiresAt: Date) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  expires: expiresAt,
});

/** Cria a sessão no banco e grava o cookie. O token só existe aqui e no cookie. */
export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const db = getDb();
  await db.insert(sessions).values({ userId, tokenHash: hashToken(token), expiresAt });
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
  // Limpeza sem índice novo, best-effort: a sessão já vale e falha aqui não pode derrubar o login.
  // Apaga expiradas e mantém só as 5 mais recentes do usuário.
  try {
    await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
    const extras = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.userId, userId))
      .orderBy(desc(sessions.createdAt))
      .offset(MAX_SESSIONS_PER_USER);
    if (extras.length) await db.delete(sessions).where(inArray(sessions.id, extras.map((r) => r.id)));
  } catch (error) {
    logger.error({ err: error instanceof Error ? error.message : "unknown" }, "falha ao aparar sessões");
  }
}

/** Usuário da sessão atual ou null (sem cookie, token desconhecido ou expirado). */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const tokenHash = hashToken(token);
  const db = getDb();
  const [row] = await db
    .select({ id: users.id, email: users.email, expiresAt: sessions.expiresAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, tokenHash))
    .limit(1);
  if (!row) return null;
  if (row.expiresAt.getTime() <= Date.now()) {
    await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
    return null;
  }
  return { id: row.id, email: row.email };
});

/** Use no início de cada página e Server Action protegidas (não basta checar na página). */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/**
 * Apaga o cookie e a sessão no banco. O cookie sai primeiro e a falha do banco é só registrada:
 * lançar aqui abortaria a action antes do redirect e o cookie poderia não ser enviado. A linha órfã expira em 7 dias.
 */
export async function destroySession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  store.delete(SESSION_COOKIE);
  if (!token) return;
  try {
    await getDb().delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  } catch (error) {
    logger.error({ err: error instanceof Error ? error.message : "unknown" }, "falha ao apagar sessão no logout");
  }
}
