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
const PLAIN_CPF = "52998224725";

type Service = typeof import("./service");
let service: Service;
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

describe("clientes no Postgres real", () => {
  it("grava o CPF cifrado, nunca em claro, e devolve só a máscara", async () => {
    const created = await service.createClient({ name: "Ana", phone: "(85) 98765-4321", cpf: "529.982.247-25" });
    expect(created.ok).toBe(true);
    const { rows } = await raw.query("select * from clients");
    expect(JSON.stringify(rows)).not.toContain(PLAIN_CPF);
    expect(rows[0].cpf_hash).toMatch(/^[0-9a-f]{64}$/);
    const client = await service.getClient(rows[0].id);
    expect(client?.cpfMasked).toBe("***.982.247-**");
    expect(JSON.stringify(await service.searchClients("ana"))).not.toContain(PLAIN_CPF);
  });

  it("CPF duplicado vira erro de campo (23505 real); sem CPF pode repetir", async () => {
    const cpf = "11144477735";
    expect((await service.createClient({ name: "Base", phone: "85987654321", cpf })).ok).toBe(true);
    expect(await service.createClient({ name: "Outra", phone: "85987654321", cpf })).toEqual({ ok: false, errors: { cpf: "CPF já cadastrado." } });
    expect((await service.createClient({ name: "Sem1", phone: "85987654321" })).ok).toBe(true);
    expect((await service.createClient({ name: "Sem2", phone: "85987654321" })).ok).toBe(true);
  });

  it("CHECKs do banco recusam dados fora do formato", async () => {
    await expect(raw.query("insert into clients (name, phone) values ('x', '123')")).rejects.toMatchObject({ constraint: "clients_phone_digits" });
    await expect(raw.query("insert into clients (name, phone, cpf_hash) values ('x', '85987654321', 'abc')")).rejects.toMatchObject({ code: "23514" });
    await expect(raw.query("insert into clients (name, phone, cpf_encrypted) values ('x', '85987654321', 'v1.a.b.c')")).rejects.toMatchObject({ constraint: "clients_cpf_pair" });
  });

  it("chave errada não derruba a listagem: CPF vira máscara genérica", async () => {
    process.env.CPF_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
    try {
      const list = await service.searchClients("ana");
      expect(list[0].cpfMasked).toBe("***.***.***-**");
    } finally {
      process.env.CPF_ENCRYPTION_KEY = Buffer.alloc(32, 5).toString("base64");
    }
  });

  it("busca por nome, telefone, curingas literais, ordenação e limite", async () => {
    await raw.query("insert into clients (name, phone) values ('100%_real', '11912345678'), ('João', '21912345678')");
    expect((await service.searchClients("100%_")).map((c) => c.name)).toEqual(["100%_real"]);
    expect((await service.searchClients("%")).map((c) => c.name)).toEqual(["100%_real"]);
    expect((await service.searchClients("(11) 91234")).map((c) => c.name)).toEqual(["100%_real"]);
    expect((await service.searchClients("JOÃO")).map((c) => c.name)).toEqual(["João"]);
    expect((await service.searchClients("joao"))).toEqual([]);
    await raw.query("insert into clients (name, phone) select 'Lote ' || g, '85987654321' from generate_series(1, 120) g");
    expect(await service.searchClients("")).toHaveLength(100);
  });

  it("getClient: id inexistente ou malformado dá null", async () => {
    expect(await service.getClient("0b0f4a3e-1b1c-4c1e-8d1a-2f3b4c5d6e7f")).toBeNull();
    expect(await service.getClient("nope")).toBeNull();
  });
});
