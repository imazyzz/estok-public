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

let trace: typeof import("./trace");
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
  trace = await import("./trace");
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

async function item(imei: string, status: string) {
  const { rows } = await raw.query(
    `insert into stock_items (kind, description, category, condition, acquisition_cost_cents, intended_price_cents, supplier, entered_on, status, imei)
     values ('serialized', 'iPhone 13', 'Celular', 'used', 200000, 300000, 'Maria', '2026-01-05', $1, $2) returning id`, [status, imei]);
  return rows[0].id as string;
}
async function sell(itemId: string, clientId: string | null, soldOn: string, warrantyDays: number, canceledOn: string | null = null) {
  const { rows } = await raw.query("insert into sales (client_id, sold_on, warranty_days, total_cents, canceled_on) values ($1, $2, $3, 300000, $4) returning id", [clientId, soldOn, warrantyDays, canceledOn]);
  await raw.query("insert into sale_items (sale_id, stock_item_id, price_cents) values ($1, $2, 300000)", [rows[0].id, itemId]);
}

describe("busca global por IMEI/S/N no Postgres real", () => {
  it("item vendido traz comprador (só id e nome), data e fim da garantia; procedência e entrada seguem", async () => {
    const { rows } = await raw.query("insert into clients (name, phone, cpf_encrypted, cpf_hash) values ('Ana Souza', '85987654321', 'v1.x.y.z', $1) returning id", ["a".repeat(64)]);
    const id = await item("350000000000001", "sold");
    await sell(id, rows[0].id, "2026-12-15", 30);
    const [found] = await trace.searchStockTrace("0000001");
    expect(found).toMatchObject({ id, status: "sold", supplier: "Maria", enteredOn: "2026-01-05" });
    expect(found.sale).toEqual({ soldOn: "2026-12-15", warrantyDays: 30, warrantyEndsOn: "2027-01-14", buyer: { id: rows[0].id, name: "Ana Souza" } });
    expect(JSON.stringify(found)).not.toMatch(/85987654321|cpf/i);
  });

  it("item em estoque não traz venda", async () => {
    await item("350000000000002", "in_stock");
    const [found] = await trace.searchStockTrace("350000000000002");
    expect(found).toMatchObject({ status: "in_stock", sale: null });
  });

  it("venda sem cliente: comprador nulo; garantia 0 termina na data da venda", async () => {
    const id = await item("350000000000003", "sold");
    await sell(id, null, "2026-02-01", 0);
    const [found] = await trace.searchStockTrace("350000000000003");
    expect(found.sale).toEqual({ soldOn: "2026-02-01", warrantyDays: 0, warrantyEndsOn: "2026-02-01", buyer: null });
  });

  it("item devolvido ao estoque não mostra a venda antiga", async () => {
    const id = await item("350000000000004", "in_stock");
    await sell(id, null, "2026-02-01", 90);
    const [found] = await trace.searchStockTrace("350000000000004");
    expect(found.sale).toBeNull();
  });

  it("venda cancelada é ignorada: usa a mais recente não cancelada, mesmo que a cancelada seja posterior", async () => {
    const id = await item("350000000000005", "sold");
    await sell(id, null, "2026-02-01", 10);
    await sell(id, null, "2026-03-01", 99, "2026-03-02"); // mais recente, mas cancelada
    const [found] = await trace.searchStockTrace("350000000000005");
    expect(found.sale).toMatchObject({ soldOn: "2026-02-01", warrantyDays: 10 });
  });

  it("item cuja única venda foi cancelada não mostra venda", async () => {
    const id = await item("350000000000006", "sold");
    await sell(id, null, "2026-02-01", 90, "2026-02-02");
    const [found] = await trace.searchStockTrace("350000000000006");
    expect(found.sale).toBeNull();
  });

  it("acha item sem IMEI por descrição/categoria, filtra por status e conta o total", async () => {
    await raw.query(
      `insert into stock_items (kind, description, category, condition, acquisition_cost_cents, intended_price_cents, supplier, entered_on, status, quantity)
       values ('quantity', 'Capinha 100%_azul', 'Acessório', 'new', 500, 1500, 'Loja', '2026-01-05', 'in_repair', 5)`);
    const service = await import("./service");
    expect((await trace.searchStockTrace("capinha 100%_")).map((i) => i.description)).toEqual(["Capinha 100%_azul"]);
    expect(await trace.searchStockTrace("acessório", "in_repair")).toHaveLength(1);
    expect(await trace.searchStockTrace("acessório", "in_stock")).toHaveLength(0);
    expect(await trace.searchStockTrace("100x_")).toHaveLength(0); // `_` e `%` são literais
    expect(await service.countStockItems("acessório")).toBe(1);
  });
});
