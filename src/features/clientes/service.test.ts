import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db";
import { logger } from "@/lib/logger";
import { cpfHash, decryptCpf, encryptCpf } from "./cpf-crypto";
import { createClient, getClient, searchClients } from "./service";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn() } }));
vi.mock("@/db", () => ({ getDb: vi.fn() }));

// Também no escopo do módulo: `row` abaixo cifra o CPF antes de qualquer beforeEach.
vi.stubEnv("CPF_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
const input = { name: "Maria", phone: "(85) 98765-4321", cpf: "529.982.247-25" };
const pgError = (code: string, constraint?: string) => Object.assign(new Error("duplicate key value (52998224725)"), { cause: { code, constraint } });

beforeEach(() => {
  vi.mocked(getDb).mockReset();
  vi.stubEnv("CPF_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
});
afterEach(() => vi.unstubAllEnvs());

describe("createClient", () => {
  it("não toca no banco com entrada inválida", async () => {
    expect(await createClient({ ...input, cpf: "111.111.111-11" })).toEqual({ ok: false, errors: { cpf: "CPF inválido. Confira os 11 dígitos." } });
    expect(getDb).not.toHaveBeenCalled();
  });

  it("grava valores normalizados; sem CPF grava null", async () => {
    const inserts: unknown[] = [];
    vi.mocked(getDb).mockReturnValue({ insert: () => ({ values: (v: unknown) => { inserts.push(v); return { returning: async () => [{ id: "c1" }] }; } }) } as never);
    expect(await createClient(input)).toEqual({ ok: true, id: "c1" });
    expect(await createClient({ ...input, cpf: "" })).toEqual({ ok: true, id: "c1" });
    const [withCpf, withoutCpf] = inserts as { cpfEncrypted: string | null; cpfHash: string | null; cpf?: string }[];
    expect(withCpf).toMatchObject({ name: "Maria", phone: "85987654321", cpfHash: cpfHash("52998224725") });
    expect(decryptCpf(withCpf.cpfEncrypted!)).toBe("52998224725");
    expect(JSON.stringify(withCpf)).not.toContain("52998224725");
    expect(withoutCpf).toEqual({ name: "Maria", phone: "85987654321", cpfEncrypted: null, cpfHash: null });
  });

  it("CPF duplicado vira erro de campo", async () => {
    vi.mocked(getDb).mockReturnValue({ insert: () => ({ values: () => ({ returning: async () => { throw pgError("23505", "clients_cpf_hash_unique"); } }) }) } as never);
    expect(await createClient(input)).toEqual({ ok: false, errors: { cpf: "CPF já cadastrado." } });
  });

  it("outro erro do banco é repropagado e o log não leva CPF nem mensagem do driver", async () => {
    vi.mocked(getDb).mockReturnValue({ insert: () => ({ values: () => ({ returning: async () => { throw pgError("08006"); } }) }) } as never);
    await expect(createClient(input)).rejects.toThrow();
    const logged = JSON.stringify(vi.mocked(logger.error).mock.calls);
    expect(logged).toBe(JSON.stringify([[{ code: "08006" }, "Failed to create client"]]));
    expect(logged).not.toContain("52998224725");
  });
});

describe("searchClients / getClient", () => {
  const dialect = new PgDialect();
  const row = { id: "c1", name: "Maria", phone: "85987654321", cpf: encryptCpf("52998224725"), createdAt: new Date(0) };
  function fakeSelect(rows: unknown[] = []) {
    const seen: { where?: unknown; limit?: number; order?: unknown[] } = {};
    const chain = {
      from: () => chain,
      where: (w: unknown) => { seen.where = w; return chain; },
      orderBy: (...o: unknown[]) => { seen.order = o; return chain; },
      limit: async (n: number) => { seen.limit = n; return rows; },
    };
    vi.mocked(getDb).mockReturnValue({ select: () => chain } as never);
    return seen;
  }

  it("termo acima de 40 caracteres não consulta o banco", async () => {
    expect(await searchClients("a".repeat(41))).toEqual([]);
    expect(getDb).not.toHaveBeenCalled();
  });

  it("vazio lista tudo (limite 100, por nome) e nunca devolve o CPF completo", async () => {
    const seen = fakeSelect([row]);
    const [client] = await searchClients(undefined);
    expect(client).toEqual({ id: "c1", name: "Maria", phone: "85987654321", cpfMasked: "***.982.247-**", createdAt: new Date(0) });
    expect(JSON.stringify(client)).not.toContain("52998224725");
    expect(seen.where).toBeUndefined();
    expect(seen.limit).toBe(100);
    expect(seen.order!.map((o) => dialect.sqlToQuery(o as never).sql)).toEqual([expect.stringMatching(/"name" asc/), expect.stringMatching(/"id" asc/)]);
  });

  it("CPF ilegível (chave trocada) não derruba a listagem e o log não leva dados", async () => {
    const stored = encryptCpf("52998224725");
    vi.stubEnv("CPF_ENCRYPTION_KEY", Buffer.alloc(32, 9).toString("base64"));
    fakeSelect([{ ...row, cpf: stored }]);
    expect((await searchClients(""))[0].cpfMasked).toBe("***.***.***-**");
    expect(JSON.stringify(vi.mocked(logger.error).mock.calls)).not.toContain("52998224725");
  });

  it("cliente sem CPF vem com cpfMasked null", async () => {
    fakeSelect([{ ...row, cpf: null }]);
    expect((await searchClients(""))[0].cpfMasked).toBeNull();
  });

  it("busca por nome (curingas escapados) ou telefone (só dígitos)", async () => {
    const seen = fakeSelect();
    await searchClients(" (85) 9876 ");
    let q = dialect.sqlToQuery(seen.where as never);
    expect(q.sql).toMatch(/"name" ilike .* or .*"phone" ilike/);
    expect(q.params).toEqual(["%(85) 9876%", "%859876%"]);
    await searchClients("Ana_");
    q = dialect.sqlToQuery(seen.where as never);
    expect(q.sql).not.toMatch(/"phone"/);
    expect(q.params).toEqual(["%Ana\\_%"]);
  });

  it("id malformado não consulta o banco; inexistente dá null", async () => {
    expect(await getClient("1; drop table clients")).toBeNull();
    expect(getDb).not.toHaveBeenCalled();
    fakeSelect([]);
    expect(await getClient("0b0f4a3e-1b1c-4c1e-8d1a-2f3b4c5d6e7f")).toBeNull();
    fakeSelect([row]);
    expect((await getClient("0b0f4a3e-1b1c-4c1e-8d1a-2f3b4c5d6e7f"))?.cpfMasked).toBe("***.982.247-**");
  });
});
