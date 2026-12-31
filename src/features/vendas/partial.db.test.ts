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
let cancel: typeof import("./cancel");
let panel: typeof import("@/features/painel/service");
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
  service = await import("./service");
  cancel = await import("./cancel");
  panel = await import("@/features/painel/service");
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

// Lote "Capa": 10 un. a R$ 10,00 cada, extras R$ 100,00 (frete).
async function lot(quantity = 10, extra = 10_000) {
  const { rows } = await raw.query(
    `insert into stock_items (kind, description, category, condition, acquisition_cost_cents, intended_price_cents, supplier, entered_on, quantity)
     values ('quantity', 'Capa', 'Acessório', 'new', 1000, 2000, 'X', '2026-01-01', $1) returning id`, [quantity]);
  if (extra) await raw.query("insert into stock_item_costs (item_id, type, amount_cents) values ($1, 'freight', $2)", [rows[0].id, extra]);
  return rows[0].id as string;
}
const sell = (id: string, quantity: number, price = `${quantity * 20},00`) => service.createSale({
  soldOn: "2026-02-01", items: [{ stockItemId: id, quantity: String(quantity), price }], payments: [{ method: "pix", amount: price }],
});
const must = async (p: ReturnType<typeof sell>) => { const r = await p; if (!r.ok) throw new Error(JSON.stringify(r.errors)); return r.id; };
const stock = async (id: string) => (await raw.query("select status, quantity from stock_items where id = $1", [id])).rows[0] as { status: string; quantity: number };
const line = async (saleId: string) => (await raw.query("select quantity, price_cents, cost_cents from sale_items where sale_id = $1", [saleId])).rows[0];

describe("venda parcial de item por quantidade (Postgres real)", () => {
  it("vende k, reduz o restante, congela custo rateado e vira sold só ao zerar", async () => {
    const id = await lot();
    const first = await must(sell(id, 4)); // extras 100,00 × 4/10 = 40,00
    expect(await stock(id)).toEqual({ status: "in_stock", quantity: 6 });
    expect(await line(first)).toMatchObject({ quantity: 4, price_cents: 8000, cost_cents: "8000" }); // 4 × 10,00 + 40,00
    const second = await must(sell(id, 6)); // restante: todos os extras que sobraram (60,00)
    expect(await stock(id)).toEqual({ status: "sold", quantity: 0 });
    expect(await line(second)).toMatchObject({ quantity: 6, cost_cents: "12000" }); // 60,00 + 60,00
    expect(await sell(id, 1)).toEqual({ ok: false, errors: { items: expect.stringContaining("não está mais em estoque") } });
  });

  it("recusa acima do restante e quantidade ≠ 1 em serializado, sem gravar nada", async () => {
    const id = await lot(3);
    const count = async () => Number((await raw.query("select count(*) from sales")).rows[0].count);
    const before = await count();
    expect(await sell(id, 4)).toEqual({ ok: false, errors: { "items.0.quantity": "Só restam 3 un. em estoque." } });
    const { rows } = await raw.query(
      `insert into stock_items (kind, description, category, condition, acquisition_cost_cents, intended_price_cents, supplier, entered_on, imei)
       values ('serialized', 'Cel', 'Celular', 'used', 100, 200, 'X', '2026-01-01', '351000000000001') returning id`);
    expect(await sell(rows[0].id, 2)).toEqual({ ok: false, errors: { "items.0.quantity": "Item serializado: quantidade 1." } });
    expect(await count()).toBe(before);
    expect(await stock(id)).toEqual({ status: "in_stock", quantity: 3 });
  });

  it("CHECKs: venda parcial exige quantidade ≥ 1; lote por quantidade aceita 0; serializado só 1", async () => {
    const id = await lot(2, 0);
    const saleId = await must(sell(id, 1));
    await expect(raw.query("update sale_items set quantity = 0 where sale_id = $1", [saleId])).rejects.toMatchObject({ constraint: "sale_items_quantity_positive" });
    await raw.query("update stock_items set quantity = 0 where id = $1", [id]);
    await expect(raw.query("update stock_items set quantity = -1 where id = $1", [id])).rejects.toMatchObject({ constraint: "stock_items_kind_identifiers" });
    await expect(raw.query("update stock_items set quantity = 0 where imei = '351000000000001'")).rejects.toMatchObject({ constraint: "stock_items_kind_identifiers" });
  });

  it("cancelar venda parcial devolve só as unidades dela e reabre o lote que tinha zerado", async () => {
    const id = await lot(10);
    const a = await must(sell(id, 4));
    const b = await must(sell(id, 6)); // zera: sold
    expect(await cancel.cancelSale(a)).toEqual({ ok: true }); // cancela depois de o restante ser vendido
    expect(await stock(id)).toEqual({ status: "in_stock", quantity: 4 });
    expect(await cancel.cancelSale(b)).toEqual({ ok: true });
    expect(await stock(id)).toEqual({ status: "in_stock", quantity: 10 });
    // Custos: os extras voltam a ser rateáveis do zero (vendas canceladas não contam).
    const c = await must(sell(id, 5));
    expect(await line(c)).toMatchObject({ quantity: 5, cost_cents: "10000" }); // 5 × 10,00 + 50,00
  });

  it("cancelar parcial com o restante ainda à venda não muda o status", async () => {
    const id = await lot(10, 0);
    const a = await must(sell(id, 3));
    await raw.query("update stock_items set status = 'reserved' where id = $1", [id]);
    expect(await cancel.cancelSale(a)).toEqual({ ok: true });
    expect(await stock(id)).toEqual({ status: "reserved", quantity: 10 });
  });

  it("histórico traz a quantidade vendida da linha", async () => {
    const id = await lot(5, 0);
    await must(sell(id, 2));
    const [latest] = await service.listRecentSales();
    expect(latest.items).toEqual([{ description: "Capa", quantity: 2, imei: null, serialNumber: null, priceCents: 4000 }]);
  });

  it("vendas simultâneas do mesmo lote: soma nunca passa do estoque e o restante fecha", async () => {
    const id = await lot(5, 0);
    const results = await Promise.all([3, 3, 2, 2, 1].map((k) => sell(id, k))); // 11 un. pedidas para 5
    const sold = (await raw.query("select coalesce(sum(quantity), 0) as q from sale_items where stock_item_id = $1", [id])).rows[0].q;
    expect(Number(sold)).toBeLessThanOrEqual(5);
    const row = await stock(id);
    expect(row.quantity).toBe(5 - Number(sold));
    expect(row.status).toBe(row.quantity === 0 ? "sold" : "in_stock");
    expect(results.filter((r) => r.ok).length).toBeGreaterThan(0);
    for (const r of results) if (!r.ok) expect(Object.keys(r.errors)[0]).toMatch(/^items/);
  });

  it("painel: estoque conta só o restante, com extras ainda não rateados", async () => {
    const before = await panel.getDashboard({ de: "2026-02-01", ate: "2026-02-28" });
    const id = await lot(10); // +10 un.; custo 100,00 + 100,00 de extras
    await must(sell(id, 4)); // rateia 40,00 de extras e leva 4 un.
    const after = await panel.getDashboard({ de: "2026-02-01", ate: "2026-02-28" });
    expect(after.stock.units - before.stock.units).toBe(6);
    expect(after.stock.costCents - before.stock.costCents).toBe(6 * 1000 + 6000); // 6 un. + extras restantes 60,00
    expect(after.stock.potentialCents - before.stock.potentialCents).toBe(6 * 2000);
    expect(after.period.costCents - before.period.costCents).toBe(8000);
  });

  it("migration 0006: backfill de lotes vendidos inteiros (quantidade da linha = lote; restante 0)", async () => {
    // Simula dados pré-0006 e reexecuta o backfill do arquivo da migration.
    const id = await lot(7, 0);
    const saleId = await must(sell(id, 7));
    await raw.query("update sale_items set quantity = 1 where sale_id = $1", [saleId]);
    await raw.query("update stock_items set quantity = 7 where id = $1", [id]);
    const { readFileSync, readdirSync } = await import("node:fs");
    const file = readdirSync("./drizzle").find((f) => f.startsWith("0006_"))!;
    const statements = readFileSync(`./drizzle/${file}`, "utf8").split("--> statement-breakpoint").filter((x) => /^\s*UPDATE/m.test(x));
    for (const st of statements) await raw.query(st);
    expect(await line(saleId)).toMatchObject({ quantity: 7 });
    expect(await stock(id)).toEqual({ status: "sold", quantity: 0 });
  });
});
