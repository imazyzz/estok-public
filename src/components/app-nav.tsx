import { cookies } from "next/headers";
import { logoutAction } from "@/app/(auth)/actions";
import { SESSION_COOKIE } from "@/features/auth/session";
import { NavLinks } from "./nav-links";

/** Só presença do cookie, sem banco: a autenticação real continua em cada página/action (`requireUser`). */
export async function AppNav() {
  if (!(await cookies()).has(SESSION_COOKIE)) return null;
  return (
    <NavLinks logout={
      <form action={logoutAction}>
        <button type="submit" className="inline-flex min-h-11 w-full items-center rounded-lg px-3 font-medium text-ink-muted hover:bg-surface-sunken hover:text-ink">Sair</button>
      </form>
    } />
  );
}
