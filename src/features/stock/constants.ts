export const KINDS = ["serialized", "quantity"] as const;
export const CONDITIONS = ["new", "used", "refurbished"] as const;
export const STATUSES = ["in_stock", "reserved", "sold", "in_repair", "returned"] as const;
export const EXTRA_COST_TYPES = ["freight", "repair", "part", "fee"] as const;

export type Kind = (typeof KINDS)[number];
export type Condition = (typeof CONDITIONS)[number];
export type Status = (typeof STATUSES)[number];
export type ExtraCostType = (typeof EXTRA_COST_TYPES)[number];

export const KIND_LABELS: Record<Kind, string> = { serialized: "Serializado (IMEI/S/N)", quantity: "Por quantidade" };
export const CONDITION_LABELS: Record<Condition, string> = { new: "Novo", used: "Usado", refurbished: "Seminovo" };
export const STATUS_LABELS: Record<Status, string> = {
  in_stock: "Em estoque", reserved: "Reservado", sold: "Vendido", in_repair: "Em reparo", returned: "Devolvido",
};
export const EXTRA_COST_LABELS: Record<ExtraCostType, string> = { freight: "Frete", repair: "Reparo", part: "Peça", fee: "Taxa" };
