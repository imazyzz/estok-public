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

let service: typeof import("./service");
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
  service = await import("./service");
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
async function item(status: string, acq: number, price: number, qty = 1) {
  const n = ++seq;
  const { rows } = await raw.query(
    `insert into stock_items (kind, description, category, condition, acquisition_cost_cents, intended_price_cents, supplier, entered_on, status, quantity, imei)
     values ($1, 'Item', 'Celular', 'used', $2, $3, 'Maria', '2026-01-05', $4, $5, $6) returning id`,
    [qty > 1 ? "quantity" : "serialized", acq, price, status, qty, qty > 1 ? null : `3500000000${String(n).padStart(5, "0")}`]);
  return rows[0].id as string;
}
async function sale(soldOn: string, total: number, costs: number[], canceledOn: string | null = null) {
  const { rows } = await raw.query("insert into sales (sold_on, total_cents, canceled_on) values ($1, $2, $3) returning id", [soldOn, total, canceledOn]);
  const id = rows[0].id as string;
  for (const cost of costs) {
    await raw.query("insert into sale_items (sale_id, stock_item_id, price_cents, cost_cents) values ($1, $2, 1000, $3)", [id, await item("sold", 1, 1), cost]);
  }
  return id;
}
const pay = (saleId: string, method: string, amount: number, fee = 0, bps = 0, installments: number | null = null, received: string | null = null) =>
  raw.query("insert into sale_payments (sale_id, method, installments, amount_cents, fee_bps, fee_cents, received_stock_item_id) values ($1, $2, $3, $4, $5, $6, $7)",
    [saleId, method, installments, amount, bps, fee, received]);

describe("getDashboard", () => {
  it("vazio: zeros e ticket nulo", async () => {
    const d = await service.getDashboard({ de: "2026-10-01", ate: "2026-10-19" });
    expect(d.stock).toEqual({ items: 0, units: 0, costCents: 0, potentialCents: 0 });
    expect(d.period).toMatchObject({ sales: 0, revenueCents: 0, netCents: 0, grossProfitCents: 0, averageTicketCents: null });
  });

  it("estoque atual e período, sem dupla contagem de joins", async () => {
    const a = await item("in_stock", 100000, 150000);
    await raw.query("insert into stock_item_costs (item_id, type, amount_cents) values ($1, 'repair', 3000), ($1, 'freight', 2000)", [a]);
    await item("reserved", 1000, 2000, 3);
    await item("in_repair", 20000, 30000);
    await item("sold", 999999, 999999);
    await item("returned", 999999, 999999);
    const received = await item("in_stock", 10000, 12000); // item recebido em troca fica no estoque
    // estoque: 4 itens, 6 unidades; custo 100000+5000 + 3000 + 20000 + 10000; potencial 150000 + 6000 + 30000 + 12000

    const s1 = await sale("2026-10-05", 100000, [30000, 20000]); // 2 itens x 3 pagamentos
    await pay(s1, "credit", 50000, 2000, 400, 1);
    await pay(s1, "trade_in", 30000, 0, 0, null, received);
    await pay(s1, "pix", 20000);
    const s2 = await sale("2026-10-19", 50000, [10000]); // limite final incluído
    await pay(s2, "debit", 25000, 500, 200);
    await pay(s2, "pix", 25000);
    const canceled = await sale("2026-10-10", 99999, [5000], "2026-10-11");
    await pay(canceled, "debit", 99999, 999, 100);
    await pay(await sale("2026-09-30", 70000, [1000]), "pix", 70000); // antes
    await pay(await sale("2026-10-20", 70000, [1000]), "pix", 70000); // depois

    const d = await service.getDashboard({ de: "2026-10-01", ate: "2026-10-19" });
    expect(d.stock).toEqual({ items: 4, units: 6, costCents: 138000, potentialCents: 198000 });
    expect(d.period).toEqual({
      sales: 2, revenueCents: 150000, feesCents: 2500, netCents: 147500,
      costCents: 60000, grossProfitCents: 87500, averageTicketCents: 75000,
    });
  });
});
