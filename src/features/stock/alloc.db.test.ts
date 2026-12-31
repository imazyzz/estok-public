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

let service: typeof import("@/features/vendas/service");
let cancel: typeof import("@/features/vendas/cancel");
let stockSvc: typeof import("./service");
let costs: typeof import("./costs");
let raw: Client;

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
  service = await import("@/features/vendas/service");
  cancel = await import("@/features/vendas/cancel");
  stockSvc = await import("./service");
  costs = await import("./costs");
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


async function lot(quantity = 10, extra = 1000) {
  const { rows } = await raw.query(
    `insert into stock_items (kind, description, category, condition, acquisition_cost_cents, intended_price_cents, supplier, entered_on, quantity)
     values ('quantity', 'Capa', 'Acessório', 'new', 0, 2000, 'X', '2026-01-01', $1) returning id`, [quantity]);
  await raw.query("insert into stock_item_costs (item_id, type, amount_cents) values ($1, 'freight', $2)", [rows[0].id, extra]);
  return rows[0].id as string;
}
const sell = async (id: string, quantity: number) => {
  const r = await service.createSale({ soldOn: "2026-02-01", items: [{ stockItemId: id, quantity: String(quantity), price: "10,00" }], payments: [{ method: "pix", amount: "10,00" }] });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.id;
};
const costId = async (id: string) => (await raw.query("select id from stock_item_costs where item_id = $1", [id])).rows[0].id as string;
const remove = (id: string, cost: string) => costs.removeExtraCost({ itemId: id, costId: cost });

describe("custo extra rateado em venda parcial (Postgres real)", () => {
  it("recusa remover extra já rateado, vende o restante e remove após cancelar", async () => {
    const id = await lot(); // 10 un., aquisição 0, extra 10,00
    const cost = await costId(id);
    const sale = await sell(id, 5); // rateia 5,00
    expect(await remove(id, cost)).toEqual({ ok: false, error: expect.stringContaining("já rateado") });
    expect((await raw.query("select count(*)::int n from stock_item_costs where id = $1", [cost])).rows[0].n).toBe(1);
    await sell(id, 5); // restante continua vendável
    expect((await raw.query("select status from stock_items where id = $1", [id])).rows[0].status).toBe("sold");
    await cancel.cancelSale(sale);
    const [other] = (await raw.query("select s.id from sales s join sale_items si on si.sale_id = s.id where si.stock_item_id = $1 and s.canceled_on is null", [id])).rows;
    await cancel.cancelSale(other.id);
    expect(await remove(id, cost)).toEqual({ ok: true });
  });

  it("remove só o extra cujo valor cabe no que sobra sem rateio", async () => {
    const id = await lot();
    await costs.addExtraCost({ itemId: id, type: "repair", amount: "20,00" });
    await sell(id, 5); // extras 30,00; rateia 15,00
    const { rows } = await raw.query("select id, type from stock_item_costs where item_id = $1", [id]);
    const idOf = (t: string) => rows.find((r) => r.type === t).id as string;
    expect(await remove(id, idOf("repair"))).toMatchObject({ ok: false }); // sobraria 10,00 < 15,00
    expect(await remove(id, idOf("freight"))).toEqual({ ok: true }); // sobra 20,00 >= 15,00
  });

  it("lista e detalhe: custo restante sem extras rateados; lote vendido mostra custo vendido", async () => {
    const id = await lot();
    const view = async () => (await stockSvc.listStockItems()).find((i) => i.id === id)!;
    await sell(id, 5);
    expect(await view()).toMatchObject({ quantity: 5, extraCostsCents: 1000, allocatedCents: 500, soldCostCents: 500, totalCostCents: 500 });
    expect(await costs.getStockItemDetail(id)).toMatchObject({ allocatedCents: 500, totalCostCents: 500 });
    await sell(id, 5);
    expect(await view()).toMatchObject({ status: "sold", quantity: 0, totalCostCents: 0, soldCostCents: 1000 });
    expect(await costs.getStockItemDetail(id)).toMatchObject({ soldCostCents: 1000, totalCostCents: 0 });
  });

  it("serializado vendido mantém custo inteiro", async () => {
    const { rows } = await raw.query(
      `insert into stock_items (kind, description, category, condition, acquisition_cost_cents, intended_price_cents, supplier, entered_on, imei)
       values ('serialized', 'Cel', 'Celular', 'used', 5000, 9000, 'X', '2026-01-01', '351000000000009') returning id`);
    await raw.query("insert into stock_item_costs (item_id, type, amount_cents) values ($1, 'repair', 700)", [rows[0].id]);
    await sell(rows[0].id, 1);
    expect(await costs.getStockItemDetail(rows[0].id)).toMatchObject({ quantity: 1, allocatedCents: 0, totalCostCents: 5700 });
  });
});
