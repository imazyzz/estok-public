export const TIME_ZONE = "America/Fortaleza";

const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE });

/** Data de hoje em America/Fortaleza no formato AAAA-MM-DD. */
export function todayInFortaleza(now: Date = new Date()): string {
  return dayFormat.format(now);
}

/** AAAA-MM-DD real do calendário (rejeita 2026-02-30). */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** AAAA-MM-DD -> DD/MM/AAAA, sem passar por Date (evita deslocamento de fuso). */
export function formatDateBR(isoDate: string): string {
  const [y, m, d] = isoDate.split("-");
  return `${d}/${m}/${y}`;
}
