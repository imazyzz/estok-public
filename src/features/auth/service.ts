import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { logger } from "@/lib/logger";
import { fieldErrors } from "@/features/stock/schema";
import { hashPassword, verifyPassword } from "./password";
import { clearFailures, tryConsume } from "./rate-limit";
import { loginSchema, registerSchema } from "./schema";
import { createSession } from "./session";

export type AuthResult = { ok: true } | { ok: false; errors: Record<string, string> };

const UNIQUE_VIOLATION = "23505";
const BAD_CREDENTIALS = "E-mail ou senha incorretos.";
const fail = (errors: Record<string, string>): AuthResult => ({ ok: false, errors });

// Hash descartável: login de e-mail inexistente gasta o mesmo tempo de um real.
let dummyHash: Promise<string> | undefined;

function getDummyHash() {
  dummyHash ??= hashPassword("giro-dummy-password").catch((error) => {
    dummyHash = undefined; // não deixa a falha em cache para sempre
    throw error;
  });
  return dummyHash;
}

export async function hasUser() {
  const [row] = await getDb().select({ id: users.id }).from(users).limit(1);
  return Boolean(row);
}

/** Cria o único usuário e abre a sessão. Bloqueado quando já existe um. */
export async function registerUser(input: unknown): Promise<AuthResult> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return fail(fieldErrors(parsed.error));
  const blocked = fail({ form: "Cadastro indisponível. Entre com a conta existente." });
  if (await hasUser()) return blocked;
  try {
    const [row] = await getDb()
      .insert(users)
      .values({ email: parsed.data.email, passwordHash: await hashPassword(parsed.data.password) })
      .returning({ id: users.id });
    try {
      await createSession(row.id);
    } catch (error) {
      // Usuário já existe: o cadastro não pode ser repetido, então orienta a usar o login.
      logger.error({ code: (error as { code?: string })?.code }, "Failed to create session after register");
      return fail({ form: "Conta criada, mas não foi possível entrar. Use o login." });
    }
    return { ok: true };
  } catch (error) {
    // UNIQUE em `singleton` cobre dois cadastros simultâneos.
    const cause = (error as { cause?: { code?: string } })?.cause ?? (error as { code?: string });
    if (cause?.code === UNIQUE_VIOLATION) return blocked;
    logger.error({ code: cause?.code }, "Failed to register user");
    throw error;
  }
}

/** Valida credenciais e abre a sessão. Erro único para e-mail inexistente e senha errada. */
export async function loginUser(input: unknown): Promise<AuthResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return fail(fieldErrors(parsed.error));
  const { email, password } = parsed.data;
  // Reserva a tentativa antes de qualquer await: requisições paralelas não furam o limite.
  if (!tryConsume(email)) return fail({ form: "Muitas tentativas. Tente de novo em alguns minutos." });
  const [user] = await getDb().select({ id: users.id, passwordHash: users.passwordHash }).from(users).where(eq(users.email, email)).limit(1);
  const valid = await verifyPassword(password, user?.passwordHash ?? (await getDummyHash().catch(() => "")));
  if (!user || !valid) return fail({ form: BAD_CREDENTIALS });
  clearFailures(email);
  await createSession(user.id);
  return { ok: true };
}
