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
let service: Service;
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

async function item(status = "in_stock", description = "iPhone 13") {
  seq += 1;
  const imei = String(350000000000000 + seq);
  const { rows } = await raw.query(
    `insert into stock_items (kind, description, category, condition, acquisition_cost_cents, intended_price_cents, supplier, entered_on, status, imei)
     values ('serialized', $1, 'Celular', 'used', 200000, 300000, 'Maria', '2026-01-01', $2, $3) returning id`, [description, status, imei]);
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
const statusOf = async (id: string) => (await raw.query("select status from stock_items where id = $1", [id])).rows[0].status;
const count = async (table: string) => Number((await raw.query(`select count(*) from ${table}`)).rows[0].count);

describe("vendas no Postgres real", () => {
  it("grava venda, itens e pagamentos mistos em centavos e baixa o estoque", async () => {
    const [a, b, clientId] = [await item(), await item(), await client()];
    const result = await service.createSale({
      ...sale([a, b]), clientId, discount: "100,00",
      payments: [{ method: "pix", amount: "2.900,00" }, { method: "credit", installments: "3", amount: "3.000,00" }],
    });
    expect(result.ok).toBe(true);
    const { rows } = await raw.query("select * from sales");
    expect(rows[0]).toMatchObject({ client_id: clientId, discount_cents: 10_000, total_cents: 590_000, warranty_days: 90 });
    expect(await statusOf(a)).toBe("sold");
    expect(await statusOf(b)).toBe("sold");
    const pays = await raw.query("select method, installments, amount_cents from sale_payments order by amount_cents");
    expect(pays.rows).toEqual([{ method: "pix", installments: null, amount_cents: 290_000 }, { method: "credit", installments: 3, amount_cents: 300_000 }]);
  });

  it("não vende de novo item já vendido, reservado ou inexistente, e nada fica gravado", async () => {
    const [free, sold, reserved] = [await item(), await item("sold"), await item("reserved")];
    const before = [await count("sales"), await count("sale_items"), await count("sale_payments")];
    for (const bad of [sold, reserved, "0b0f4a3e-1b1c-4c1e-8d1a-2f3b4c5d6e7f"]) {
      const result = await service.createSale(sale([free, bad]));
      expect(result).toEqual({ ok: false, errors: { items: expect.stringContaining("não está mais em estoque") } });
    }
    expect(await statusOf(free)).toBe("in_stock"); // o item livre não foi baixado junto
    expect([await count("sales"), await count("sale_items"), await count("sale_payments")]).toEqual(before);
  });

  it("duas vendas simultâneas do mesmo IMEI: só uma vence", async () => {
    const shared = await item();
    const other = await item();
    const results = await Promise.all([service.createSale(sale([shared])), service.createSale(sale([shared, other])), service.createSale(sale([shared]))]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const { rows } = await raw.query("select count(*) from sale_items where stock_item_id = $1", [shared]);
    expect(Number(rows[0].count)).toBe(1);
    expect(await statusOf(shared)).toBe("sold");
    // Perdedora que incluía `other` desfez a baixa dele (a menos que ela mesma tenha vencido).
    const winnerHadOther = results[1].ok;
    expect(await statusOf(other)).toBe(winnerHadOther ? "sold" : "in_stock");
  });

  it("vendas concorrentes com itens em ordens opostas não dão deadlock", async () => {
    const [x, y] = [await item(), await item()];
    const results = await Promise.all([service.createSale(sale([x, y])), service.createSale(sale([y, x]))]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it("soma de pagamentos errada não grava nada", async () => {
    const id = await item();
    const before = await count("sales");
    const result = await service.createSale({ ...sale([id]), payments: [{ method: "pix", amount: "2.999,99" }] });
    expect(result.ok).toBe(false);
    expect(await count("sales")).toBe(before);
    expect(await statusOf(id)).toBe("in_stock");
  });

  it("cliente inexistente: erro de campo (23503 real) e item continua em estoque", async () => {
    const id = await item();
    const result = await service.createSale({ ...sale([id]), clientId: "0b0f4a3e-1b1c-4c1e-8d1a-2f3b4c5d6e7f" });
    expect(result).toEqual({ ok: false, errors: { clientId: "Cliente não encontrado." } });
    expect(await statusOf(id)).toBe("in_stock");
  });

  it("CHECKs do banco recusam valores fora do formato", async () => {
    const { rows } = await raw.query("select id from sales limit 1");
    await expect(raw.query("insert into sales (sold_on, total_cents) values ('2026-01-01', 0)")).rejects.toMatchObject({ constraint: "sales_amounts" });
    await expect(raw.query("insert into sale_payments (sale_id, method, amount_cents) values ($1, 'credit', 100)", [rows[0].id])).rejects.toMatchObject({ constraint: "sale_payments_installments" });
    await expect(raw.query("insert into sale_payments (sale_id, method, installments, amount_cents) values ($1, 'pix', 2, 100)", [rows[0].id])).rejects.toMatchObject({ constraint: "sale_payments_installments" });
  });

  it("histórico do cliente traz itens, pagamentos e só as compras dele", async () => {
    const [mine, other] = [await client(), await client()];
    const [a, b] = [await item("in_stock", "Galaxy S23"), await item()];
    expect((await service.createSale({ ...sale([a]), clientId: mine })).ok).toBe(true);
    expect((await service.createSale({ ...sale([b]), clientId: other })).ok).toBe(true);
    const history = await service.listClientPurchases(mine);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ totalCents: 300_000, warrantyDays: 90, payments: [{ method: "pix", installments: null, amountCents: 300_000 }] });
    expect(history[0].items).toEqual([{ description: "Galaxy S23", quantity: 1, imei: expect.stringMatching(/^\d{15}$/), serialNumber: null, priceCents: 300_000 }]);
    expect(await service.listClientPurchases("nope")).toEqual([]);
  });

  it("taxa de cartão: grava bps e centavos por forma e o líquido sai do histórico", async () => {
    const [a, clientId] = [await item(), await client()];
    const result = await service.createSale({ ...sale([a]), clientId, payments: [{ method: "pix", amount: "1.000,00" }, { method: "credit", installments: "2", fee: "2,5", amount: "2.000,00" }] });
    expect(result.ok).toBe(true);
    const pays = await raw.query("select method, fee_bps, fee_cents from sale_payments where sale_id = $1", [result.ok ? result.id : ""]);
    expect(pays.rows.find((r) => r.method === "credit")).toMatchObject({ fee_bps: 250, fee_cents: 5_000 });
    const [view] = await service.listClientPurchases(clientId);
    expect(view).toMatchObject({ totalCents: 300_000, netCents: 295_000 });
    expect(view.payments.find((p) => p.method === "credit")).toMatchObject({ feeBps: 250, feeCents: 5_000 });
  });

  it("snapshot de custo: aquisição × quantidade + extras no momento da venda, imune a custos posteriores", async () => {
    const a = await item();
    await raw.query("insert into stock_item_costs (item_id, type, amount_cents) values ($1, 'freight', 5000)", [a]);
    const { rows } = await raw.query(
      `insert into stock_items (kind, description, category, condition, acquisition_cost_cents, intended_price_cents, supplier, entered_on, quantity)
       values ('quantity', 'Capa', 'Acessório', 'new', 1000, 2000, 'X', '2026-01-01', 3) returning id`);
    const lot = rows[0].id as string;
    const result = await service.createSale({ ...sale([a, lot]), items: [{ stockItemId: a, price: "3.000,00" }, { stockItemId: lot, quantity: "3", price: "3.000,00" }], payments: [{ method: "pix", amount: "6.000,00" }] });
    expect(result.ok).toBe(true);
    await raw.query("insert into stock_item_costs (item_id, type, amount_cents) values ($1, 'repair', 9999)", [a]);
    const costs = await raw.query("select stock_item_id, cost_cents from sale_items where stock_item_id in ($1, $2)", [a, lot]);
    expect(Object.fromEntries(costs.rows.map((r) => [r.stock_item_id, Number(r.cost_cents)]))).toEqual({ [a]: 205_000, [lot]: 3_000 });
  });

  const tradeIn = (imei: string, extra: Record<string, string> = {}) => ({
    method: "trade_in", amount: "1.000,00", tradeDescription: "iPhone 11", tradeCategory: "Celular", tradeCondition: "refurbished",
    tradeImei: imei, tradeIntendedPrice: "1.200,00", ...extra,
  });

  it("troca: item recebido entra em estoque com custo = valor abatido, ligado à venda e ao cliente", async () => {
    const [a, clientId] = [await item(), await client()];
    const result = await service.createSale({ ...sale([a]), clientId, payments: [{ method: "pix", amount: "2.000,00" }, tradeIn("350999999999991")] });
    expect(result.ok).toBe(true);
    const { rows } = await raw.query("select *, entered_on::text as entered_text from stock_items where imei = '350999999999991'");
    expect(rows[0]).toMatchObject({ status: "in_stock", kind: "serialized", quantity: 1, acquisition_cost_cents: 100_000, intended_price_cents: 120_000, supplier: "Ana", condition: "refurbished" });
    expect(rows[0].entered_text).toBe("2026-02-01");
    const link = await raw.query("select received_stock_item_id from sale_payments where method = 'trade_in' and received_stock_item_id = $1", [rows[0].id]);
    expect(link.rowCount).toBe(1);
    const [view] = await service.listClientPurchases(clientId);
    expect(await (await import("./trade-in")).getTradeInOrigin(rows[0].id)).toEqual({ saleId: result.ok ? result.id : "", soldOn: "2026-02-01", canceledOn: null, client: { id: clientId, name: "Ana" } });
    expect(await (await import("./trade-in")).getTradeInOrigin(a)).toBeNull();
    expect(view.payments.find((p) => p.method === "trade_in")?.received).toEqual({ id: rows[0].id, description: "iPhone 11", imei: "350999999999991", serialNumber: null });
  });

  it("troca sem cliente usa procedência genérica; S/N sozinho serve", async () => {
    const a = await item();
    const result = await service.createSale({ ...sale([a]), payments: [{ method: "pix", amount: "2.000,00" }, tradeIn("", { tradeSerialNumber: "abc123xyz" })] });
    expect(result.ok).toBe(true);
    const { rows } = await raw.query("select supplier, imei, serial_number from stock_items where serial_number = 'ABC123XYZ'");
    expect(rows).toEqual([{ supplier: "Troca (consumidor não identificado)", imei: null, serial_number: "ABC123XYZ" }]);
  });

  it("IMEI da troca já cadastrado: erro no campo e a venda inteira é desfeita", async () => {
    const [a, taken] = [await item(), await item()];
    const imei = (await raw.query("select imei from stock_items where id = $1", [taken])).rows[0].imei as string;
    const before = [await count("sales"), await count("sale_items"), await count("sale_payments"), await count("stock_items")];
    const result = await service.createSale({ ...sale([a]), payments: [{ method: "pix", amount: "2.000,00" }, tradeIn(imei)] });
    expect(result).toEqual({ ok: false, errors: { "payments.1.tradeImei": "IMEI já cadastrado." } });
    expect([await count("sales"), await count("sale_items"), await count("sale_payments"), await count("stock_items")]).toEqual(before);
    expect(await statusOf(a)).toBe("in_stock");
  });

  it("CHECKs: troca exige item recebido, taxa só em cartão e item recebido é único", async () => {
    const { rows } = await raw.query("select id from sales limit 1");
    const saleId = rows[0].id;
    await expect(raw.query("insert into sale_payments (sale_id, method, amount_cents) values ($1, 'trade_in', 100)", [saleId])).rejects.toMatchObject({ constraint: "sale_payments_received_item" });
    await expect(raw.query("insert into sale_payments (sale_id, method, amount_cents, fee_bps, fee_cents) values ($1, 'pix', 100, 100, 1)", [saleId])).rejects.toMatchObject({ constraint: "sale_payments_fee_card_only" });
    await expect(raw.query("insert into sale_payments (sale_id, method, amount_cents, fee_bps, fee_cents) values ($1, 'debit', 100, 100, 101)", [saleId])).rejects.toMatchObject({ constraint: "sale_payments_fee" });
    await expect(raw.query("insert into sale_payments (sale_id, method, amount_cents, fee_bps, fee_cents) values ($1, 'debit', 100, 2001, 1)", [saleId])).rejects.toMatchObject({ constraint: "sale_payments_fee" });
    const linked = (await raw.query("select received_stock_item_id as id from sale_payments where received_stock_item_id is not null limit 1")).rows[0].id;
    await expect(raw.query("insert into sale_payments (sale_id, method, amount_cents, received_stock_item_id) values ($1, 'trade_in', 100, $2)", [saleId, linked])).rejects.toMatchObject({ constraint: "sale_payments_received_item_unique" });
  });
});
