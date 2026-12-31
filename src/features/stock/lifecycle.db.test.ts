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

let costs: typeof import("./costs");
let status: typeof import("./status");
let raw: Client;

beforeAll(async () => {
  const admin = new Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${dbName}"`);
  await admin.end();
  raw = new Client({ connectionString: testUrl });
  await raw.connect();
  await migrate(drizzle({ client: raw }), { migrationsFolder: "./drizzle" });
  process.env.DATABASE_URL = testUrl;
  costs = await import("./costs");
  status = await import("./status");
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

let seq = 0;
async function item(st: string) {
  const { rows } = await raw.query(
    `insert into stock_items (kind, description, category, condition, acquisition_cost_cents, intended_price_cents, supplier, entered_on, status, imei)
     values ('serialized', 'iPhone 13', 'Celular', 'used', 200000, 300000, 'Maria', '2026-01-05', $1, $2) returning id`, [st, `3500000000${String(++seq).padStart(5, "0")}`]);
  return rows[0].id as string;
}
const statusOf = async (id: string) => (await raw.query("select status from stock_items where id = $1", [id])).rows[0].status;

describe("custo extra depois do cadastro", () => {
  it("grava e soma ao custo total", async () => {
    const id = await item("in_stock");
    expect(await costs.addExtraCost({ itemId: id, type: "repair", amount: "100,00" })).toEqual({ ok: true });
    expect(await costs.addExtraCost({ itemId: id, type: "freight", amount: "25,50" })).toEqual({ ok: true });
    const detail = await costs.getStockItemDetail(id);
    expect(detail).toMatchObject({ extraCostsCents: 12550, totalCostCents: 212550 });
    expect(detail?.costs).toHaveLength(2);
  });

  it("recusa item vendido, inexistente e acima do teto, sem gravar", async () => {
    const sold = await item("sold");
    expect(await costs.addExtraCost({ itemId: sold, type: "fee", amount: "1,00" })).toMatchObject({ ok: false });
    expect(await costs.addExtraCost({ itemId: "6f1c2b0e-5d3a-4b7e-9a10-2c8f4e1d7a33", type: "fee", amount: "1,00" })).toMatchObject({ ok: false });
    const id = await item("in_stock");
    expect(await costs.addExtraCost({ itemId: id, type: "part", amount: "1.000.000,00" })).toEqual({ ok: true });
    expect(await costs.addExtraCost({ itemId: id, type: "part", amount: "0,01" })).toMatchObject({ ok: false, errors: { amount: expect.any(String) } });
    expect((await raw.query("select count(*)::int n from stock_item_costs where item_id = any($1)", [[sold, id]])).rows[0].n).toBe(1);
  });

  it("custos concorrentes não furam o teto", async () => {
    const id = await item("in_stock");
    const results = await Promise.all(Array.from({ length: 5 }, () => costs.addExtraCost({ itemId: id, type: "fee", amount: "300.000,00" })));
    expect(results.filter((r) => r.ok)).toHaveLength(3);
  });
});

describe("remoção de custo extra", () => {
  const costOf = async (id: string) => (await raw.query("select id from stock_item_costs where item_id = $1", [id])).rows.map((r) => r.id as string);

  it("remove o custo e reduz o total", async () => {
    const id = await item("in_stock");
    await costs.addExtraCost({ itemId: id, type: "repair", amount: "100,00" });
    await costs.addExtraCost({ itemId: id, type: "fee", amount: "10,00" });
    const [first] = await costOf(id);
    expect(await costs.removeExtraCost({ itemId: id, costId: first })).toEqual({ ok: true });
    expect(await costOf(id)).toHaveLength(1);
    expect(await costs.removeExtraCost({ itemId: id, costId: first })).toMatchObject({ ok: false });
  });

  it("recusa item vendido, custo de outro item e ids inválidos, sem apagar", async () => {
    const sold = await item("in_stock");
    await costs.addExtraCost({ itemId: sold, type: "part", amount: "5,00" });
    const [soldCost] = await costOf(sold);
    await raw.query("update stock_items set status = 'sold' where id = $1", [sold]);
    expect(await costs.removeExtraCost({ itemId: sold, costId: soldCost })).toMatchObject({ ok: false });
    const other = await item("in_stock");
    expect(await costs.removeExtraCost({ itemId: other, costId: soldCost })).toMatchObject({ ok: false });
    expect(await costs.removeExtraCost({ itemId: "x", costId: soldCost })).toMatchObject({ ok: false });
    expect(await costOf(sold)).toEqual([soldCost]);
  });
});

describe("troca manual de status", () => {
  it("transita entre os status não vendidos", async () => {
    const id = await item("in_stock");
    for (const s of ["reserved", "in_repair", "returned", "in_stock"]) {
      expect(await status.changeItemStatus({ itemId: id, status: s })).toEqual({ ok: true });
      expect(await statusOf(id)).toBe(s);
    }
  });

  it("item vendido não muda, nem para sold", async () => {
    const id = await item("sold");
    expect(await status.changeItemStatus({ itemId: id, status: "in_stock" })).toMatchObject({ ok: false });
    expect(await status.changeItemStatus({ itemId: id, status: "sold" })).toMatchObject({ ok: false });
    expect(await statusOf(id)).toBe("sold");
    const free = await item("in_stock");
    expect(await status.changeItemStatus({ itemId: free, status: "sold" })).toMatchObject({ ok: false });
    expect(await statusOf(free)).toBe("in_stock");
  });
});
