// shortcut: contador em memória por processo; some no restart e não é compartilhado entre instâncias. Mover para o banco ao rodar em várias instâncias/serverless.
const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60_000;
const MAX_KEYS = 1_000;

const failures = new Map<string, { count: number; resetAt: number }>();

function current(key: string, now: number) {
  const entry = failures.get(key);
  if (!entry || entry.resetAt <= now) return undefined;
  return entry;
}

export function isLimited(key: string, now = Date.now()) {
  return (current(key, now)?.count ?? 0) >= MAX_FAILURES;
}

/**
 * Reserva uma tentativa de forma síncrona (antes de qualquer await), para que requisições paralelas não furem o limite.
 * Falso quando a chave já está limitada ou quando o mapa está cheio de chaves ativas (chave nova é recusada).
 */
export function tryConsume(key: string, now = Date.now()) {
  const entry = current(key, now);
  if (entry) {
    if (entry.count >= MAX_FAILURES) return false;
    entry.count++;
    return true;
  }
  if (failures.size >= MAX_KEYS && !makeRoom(now)) return false;
  failures.set(key, { count: 1, resetAt: now + WINDOW_MS });
  return true;
}

// Só expiradas saem: expulsar chave ativa deixaria um atacante zerar o contador do dono inundando e-mails novos (fail closed).
function makeRoom(now: number) {
  for (const [k, v] of failures) if (v.resetAt <= now) failures.delete(k);
  return failures.size < MAX_KEYS;
}

export function clearFailures(key: string) {
  failures.delete(key);
}
