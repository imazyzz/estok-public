/** Custo total = custo unitário × quantidade + custos extras do item (centavos). */
export function totalCostCents(unitCostCents: number, quantity: number, extraCostsCents: number): number {
  return unitCostCents * quantity + extraCostsCents;
}
