import { migrate } from "drizzle-orm/node-postgres/migrator";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// Banco descartável criado a partir de DATABASE_URL; o banco de desenvolvimento não é tocado.
const dbName = `giro_test_${process.pid}_${Date.now()}`;
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL ausente: defina em .env.local");
const adminUrl = process.env.DATABASE_URL;
const testUrl = (() => { const u = new URL(adminUrl); u.pathname = `/${dbName}`; return u.toString(); })();

type Service = typeof import("./service");
type Cancel = typeof import("./cancel");
type Trace = typeof import("@/features/stock/trace");
let service: Service;
let cancel: Cancel;
let trace: Trace;
let raw: Client;
let seq = 0;

beforeAll(async () => {
  process.env.CPF_ENCRYPTION_KEY = Buffer.alloc(32, 5).toString("base64");
  const admin = new Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${dbName}"`);
  await admin.end();
  raw = new Client({ connectionString: testUrl });
  await raw.connect();
  await migrate(drizzle({ client: raw }), { migrationsFolder: "./drizzle" });
  process.env.DATABASE_URL = testUrl;
  service = await import("./service");
  cancel = await import("./cancel");
  trace = await import("@/features/stock/trace");
});

afterAll(async () => {
  const { closeDatabase } = await import("@/db");
  await closeDatabase();
  await raw?.end();
  const admin = new Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  await admin.end();
});

async function item() {
  seq += 1;
  const imei = String(360000000000000 + seq);
  const { rows } = await raw.query(
    `insert into stock_items (kind, description, category, condition, acquisition_cost_cents, intended_price_cents, supplier, entered_on, status, imei)
     values ('serialized', 'iPhone 13', 'Celular', 'used', 200000, 300000, 'Maria', '2026-01-01', 'in_stock', $1) returning id`, [imei]);
  return rows[0].id as string;
}
async function client() {
  const { rows } = await raw.query("insert into clients (name, phone) values ('Ana', '85987654321') returning id");
  return rows[0].id as string;
}
const sale = (ids: string[], extra: Record<string, unknown> = {}) => ({
  soldOn: "2026-02-01", warrantyDays: "90",
  items: ids.map((stockItemId) => ({ stockItemId, price: "3.000,00" })),
  payments: [{ method: "pix", amount: `${ids.length * 3000},00` }],
  ...extra,
});
async function sell(ids: string[], extra: Record<string, unknown> = {}) {
  const result = await service.createSale(sale(ids, extra));
  if (!result.ok) throw new Error("venda de teste falhou");
  return result.id;
}
const statusOf = async (id: string) => (await raw.query("select status from stock_items where id = $1", [id])).rows[0].status;
const canceledOn = async (id: string) => (await raw.query("select canceled_on::text as canceled_on from sales where id = $1", [id])).rows[0].canceled_on as string | null;
const NOT_FOUND = { ok: false, error: "Venda não encontrada." };
const ALREADY = { ok: false, error: "Esta venda já foi cancelada." };

describe("cancelamento de venda no Postgres real", () => {
  it("devolve os itens a in_stock, marca a data e mantém a venda no histórico", async () => {
    const [a, b, clientId] = [await item(), await item(), await client()];
    const id = await sell([a, b], { clientId });
    expect(await cancel.cancelSale(id)).toEqual({ ok: true });
    expect(await statusOf(a)).toBe("in_stock");
    expect(await statusOf(b)).toBe("in_stock");
    expect(await canceledOn(id)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const history = await service.listClientPurchases(clientId);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ id, totalCents: 600_000, canceledOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    expect(history[0].items).toHaveLength(2); // itens e pagamentos continuam registrados
  });

  it("cancelar duas vezes recusa a segunda e não mexe em item revendido", async () => {
    const a = await item();
    const first = await sell([a]);
    expect(await cancel.cancelSale(first)).toEqual({ ok: true });
    const second = await sell([a]); // item recancelado e revendido
    expect(await statusOf(a)).toBe("sold");
    expect(await cancel.cancelSale(first)).toEqual(ALREADY);
    expect(await statusOf(a)).toBe("sold"); // a venda nova segue de pé
    expect(await canceledOn(second)).toBeNull();
    expect(await cancel.cancelSale(second)).toEqual({ ok: true });
    expect(await statusOf(a)).toBe("in_stock");
  });

  it("cancelamentos concorrentes: só um vence", async () => {
    const [a, b] = [await item(), await item()];
    const id = await sell([a, b]);
    const results = await Promise.all([1, 2, 3, 4].map(() => cancel.cancelSale(id)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([ALREADY, ALREADY, ALREADY]);
    expect(await statusOf(a)).toBe("in_stock");
  });

  it("cancelar e vender o mesmo item ao mesmo tempo não deixa estado inconsistente", async () => {
    const a = await item();
    const id = await sell([a]);
    const [c, s] = await Promise.all([cancel.cancelSale(id), service.createSale(sale([a]))]);
    expect(c.ok).toBe(true); // a nova venda ou perde (item ainda sold) ou vence depois do cancelamento
    expect(await statusOf(a)).toBe(s.ok ? "sold" : "in_stock");
  });

  it("busca global: item restaurado é achado em estoque, sem venda; revenda mostra só a nova", async () => {
    const a = await item();
    const imei = (await raw.query("select imei from stock_items where id = $1", [a])).rows[0].imei as string;
    const first = await sell([a], { soldOn: "2026-02-01", warrantyDays: "10" });
    expect((await trace.searchStockTrace(imei))[0]).toMatchObject({ status: "sold", sale: { soldOn: "2026-02-01" } });
    await cancel.cancelSale(first);
    expect((await trace.searchStockTrace(imei))[0]).toMatchObject({ id: a, status: "in_stock", sale: null });
    await sell([a], { soldOn: "2026-03-01", warrantyDays: "30" });
    expect((await trace.searchStockTrace(imei))[0]).toMatchObject({ status: "sold", sale: { soldOn: "2026-03-01", warrantyDays: 30 } });
  });

  it("item fora de sold (estado inconsistente): recusa e não cancela nem restaura nada", async () => {
    const [a, b] = [await item(), await item()];
    const id = await sell([a, b]);
    await raw.query("update stock_items set status = 'in_repair' where id = $1", [b]);
    const result = await cancel.cancelSale(id);
    expect(result.ok).toBe(false);
    expect(await canceledOn(id)).toBeNull();
    expect(await statusOf(a)).toBe("sold"); // rollback: o outro item não foi restaurado
    expect(await statusOf(b)).toBe("in_repair");
  });

  it("id inexistente ou inválido não grava nada", async () => {
    expect(await cancel.cancelSale("0b0f4a3e-1b1c-4c1e-8d1a-2f3b4c5d6e7f")).toEqual(NOT_FOUND);
    expect(await cancel.cancelSale("não-é-uuid")).toEqual(NOT_FOUND);
  });

  it("venda com troca: cancela, itens voltam, item recebido permanece em estoque e o histórico o expõe", async () => {
    const [a, clientId] = [await item(), await client()];
    const result = await service.createSale({
      ...sale([a]), clientId,
      payments: [{ method: "pix", amount: "2.000,00" }, { method: "trade_in", amount: "1.000,00", tradeDescription: "Moto G", tradeCategory: "Celular", tradeCondition: "used", tradeImei: "352000000000001", tradeIntendedPrice: "1.100,00" }],
    });
    if (!result.ok) throw new Error("venda de teste falhou");
    expect(await cancel.cancelSale(result.id)).toEqual({ ok: true });
    expect(await statusOf(a)).toBe("in_stock");
    const received = (await raw.query("select id, status from stock_items where imei = '352000000000001'")).rows[0];
    expect(received.status).toBe("in_stock"); // não é tocado: decisão manual
    const [view] = await service.listClientPurchases(clientId);
    expect(view.canceledOn).not.toBeNull();
    expect(view.payments.find((p) => p.method === "trade_in")?.received).toMatchObject({ description: "Moto G", imei: "352000000000001" });
    expect(await cancel.cancelSale(result.id)).toEqual(ALREADY);
  });
});
