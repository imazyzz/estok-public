# Preparação local

## Pré-requisitos

Node 24 (`node -v`) e pnpm 12 (`pnpm -v`). Docker (Postgres local); build e testes não precisam de banco.

## Primeira execução

```bash
pnpm install
docker compose up -d --wait
cp .env.example .env.local   # defina DATABASE_URL (ver Banco) e CPF_ENCRYPTION_KEY (openssl rand -base64 32)
pnpm db:migrate
pnpm dev
```

Variáveis (ver `.env.example`): `DATABASE_URL`, `DATABASE_URL_UNPOOLED` (opcional), `LOG_LEVEL`, `CPF_ENCRYPTION_KEY` (obrigatória para cadastrar/listar clientes com CPF; gere com `openssl rand -base64 32`, uma por ambiente, e guarde backup: sem ela os CPFs gravados ficam ilegíveis). `.env.local` é ignorado pelo Git; nunca use `NEXT_PUBLIC_*` para segredos.

## Banco

Dev local com Docker (`docker-compose.yml`, Postgres 17, credenciais só de desenvolvimento):

```bash
docker compose up -d --wait   # sobe giro-db em 127.0.0.1:5432
```

`.env.local`: `DATABASE_URL=postgres://giro:giro@localhost:5432/giro`. Parar: `docker compose stop`; apagar dados: `docker compose down -v`.

Para outro banco (Neon, Supabase etc.), troque só `DATABASE_URL` (e `DATABASE_URL_UNPOOLED` se o provedor exigir conexão direta para migrations). Fluxo: `pnpm db:generate` → revisar o SQL em `drizzle/` → `pnpm db:migrate` no destino correto. Nunca use produção para testes. Schemas em `src/db/schema/` (`stock.ts`: migration `0000`; `auth.ts`: migration `0001`; `clients.ts`: migration `0002`).

Primeiro acesso: abra `/cadastro` e crie a conta única (e-mail e senha de 10+ caracteres); depois o cadastro fecha e o acesso é por `/login`. Sem recuperação por e-mail: para zerar, `docker compose down -v` (local).

## Verificar

`pnpm check` (lint, tipos, regras, testes, build). Não precisa de credenciais.

## Agentes

Leia [AGENTS.md](../AGENTS.md). [CLAUDE.md](../CLAUDE.md) importa as mesmas instruções. Skills locais, integrações e escopos: [setup.md](setup.md).

## Dificuldades conhecidas

- `pnpm typecheck` falhava com `Cannot find name 'LayoutProps'` sem os tipos de rota; o script agora roda `next typegen` antes do `tsc`.
- `pnpm add` terminava com `ERR_PNPM_IGNORED_BUILDS` por scripts de build do `esbuild`; `esbuild: false` foi registrado em `pnpm-workspace.yaml`.
