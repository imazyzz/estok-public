"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/features/auth/session";
import { addExtraCost, removeExtraCost } from "@/features/stock/costs";
import { changeItemStatus } from "@/features/stock/status";
import { logger } from "@/lib/logger";

export type ItemFormState = { ok: boolean; errors: Record<string, string> };

const str = (formData: FormData, key: string) => { const v = formData.get(key); return typeof v === "string" ? v : undefined; };
const failed = (error: unknown, what: string): ItemFormState => {
  const cause = (error as { cause?: { code?: string } })?.cause;
  logger.error({ code: cause?.code }, what);
  return { ok: false, errors: { form: "Não foi possível salvar. Tente de novo." } };
};

export async function addCostAction(_prev: ItemFormState, formData: FormData): Promise<ItemFormState> {
  // A página protegida não protege a action: ela é um endpoint próprio.
  await requireUser();
  try {
    const result = await addExtraCost({ itemId: str(formData, "itemId"), type: str(formData, "type"), amount: str(formData, "amount") });
    if (!result.ok) return { ok: false, errors: result.errors };
    revalidatePath("/estoque", "layout");
    return { ok: true, errors: {} };
  } catch (error) {
    return failed(error, "Failed to add extra cost");
  }
}

export async function changeStatusAction(_prev: ItemFormState, formData: FormData): Promise<ItemFormState> {
  await requireUser();
  try {
    const result = await changeItemStatus({ itemId: str(formData, "itemId"), status: str(formData, "status") });
    if (!result.ok) return { ok: false, errors: { form: result.error } };
    revalidatePath("/estoque", "layout");
    return { ok: true, errors: {} };
  } catch (error) {
    return failed(error, "Failed to change stock status");
  }
}

export async function removeCostAction(_prev: ItemFormState, formData: FormData): Promise<ItemFormState> {
  await requireUser();
  try {
    const result = await removeExtraCost({ itemId: str(formData, "itemId"), costId: str(formData, "costId") });
    if (!result.ok) return { ok: false, errors: { form: result.error } };
    revalidatePath("/estoque", "layout");
    return { ok: true, errors: {} };
  } catch (error) {
    return failed(error, "Failed to remove extra cost");
  }
}
