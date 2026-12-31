# Setup e evidências

## Origem e contexto

- Data: 2026-10-17.
- Toolkit: `soumatheusgomes/vibe-coding-toolkit`, revisão `f13bb354363dafef8ce8d8f605856cc9e1cc52cc` (clone temporário fora do app; nada copiado em bloco).
- Produto: Giro (ver `PRODUCT.md`). Cliente: Claude Code 2.1.302, modelo e autenticação da sessão preservados; nenhuma política de subagentes configurada.
- Runtime: Node 24.22, pnpm 12.14.

## Decisões e fontes

- `create-next-app@latest` (Next 16.4.2) com App Router, TS, Tailwind, ESLint, `src/`, `@/*`, pnpm, sem Git, sem React Compiler. O scaffold habilitou `cacheComponents` e `partialPrefetching`; removidos (produto dinâmico). Fonte: `docs/04-project-bootstrap.md` do toolkit; revisar em listagens pesadas.
- Núcleo: Drizzle + `pg`, Zod, `server-only`, Pino, clsx/tailwind-merge, Vitest; `@types/node@24` (runtime Node 24) e `@next/env` 16.4.2 alinhado ao Next. Todos em canal estável.
- Context7 consultado só para resolver `drizzle-orm`; APIs não precisaram de ajuste além dos templates.
- `esbuild: false` em `pnpm-workspace.yaml` para encerrar `ERR_PNPM_IGNORED_BUILDS` (binário vem por pacote opcional).

## Componentes

| Componente | Ação e motivo | Escopo | Estado e evidência |
|---|---|---|---|
| Next/núcleo servidor/testes | Instalado conforme guia | Projeto | **Validado**: `pnpm check` aprovado |
| Templates `next/` | Copiados sem `.example`; `.env.example` mantido e liberado no `.gitignore` | Projeto | **Validado**: `pnpm test` verde (ver `docs/quality.md`) |
| ESLint perfil completo + `eslint-rules/` + self-check | Aplicado | Projeto | **Validado**: `lint`, `lint:rules` |
| Skills Vercel (8 web) + `find-skills` | Instaladas por `npx skills add ... --agent claude-code`; cópias em `.claude/skills/`, `skills-lock.json` | Projeto | **Validado** (presença, `skills list`); descoberta em sessão nova **pendente**. `vercel-react-native-skills` omitida (sem app nativo) |
| Ponytail, Caveman, Superpowers | Reutilizados | Usuário (plugins) | **Validado**: instalados em `installed_plugins.json` e ativos na sessão |
| RTK 1.0.1 | Reutilizado | Usuário | **Validado**: binário presente, saída condensada na sessão |
| Context7 | Conexão MCP ativa reutilizada; sem `.mcp.json` | Usuário | **Validado**: `resolve-library-id` respondeu |
| Graphify 0.9.92 | `.graphifyignore` copiado; grafo inicial sem LLM | Projeto | **Validado**: `graphify-out/graph.json` com 142 nós/191 arestas (só código, sem clusters); `graphify-out/` ignorado pelo Git |

## Documentação criada

PRODUCT.md, README.md, AGENTS.md (bloco do Next preservado), CLAUDE.md (`@AGENTS.md`), docs/architecture.md, design.md, onboarding.md, quality.md e setup.md, com conteúdo do projeto. Repositório estava vazio (só `.git`); nada consolidado.

## Verificações

| Item | Estado | Evidência |
|---|---|---|
| `pnpm lint` / `typecheck` / `lint:rules` | Validado | Sem erros; regras `ok` |
| `pnpm test` | Validado | 22 arquivos, 198 testes; sem banco. `pnpm test:db` (5 testes, Postgres local) fica fora do `pnpm check` |
| `pnpm build` | Validado | Compilado; rotas `/` e `/_not-found` estáticas, `/estoque` dinâmica |
| `pnpm db:generate` | Validado | "0 tables, nothing to migrate" no bootstrap (histórico); depois do estoque, gera `drizzle/0000_*.sql` |
| HTTP | Validado | `pnpm start` na porta 3917: 200 e `<h1>Giro`; processo encerrado |
| `pnpm audit --prod` | Validado | Nenhuma vulnerabilidade |
| `pnpm audit` (com dev) | Pendente | 1 alta: `braces` ≤3.0.3 via `eslint-config-next`; 1 moderada: `esbuild` ≤0.24.2 via `drizzle-kit`. Só ferramentas de desenvolvimento; sem correção forçada |
| Postgres local (Docker) | Validado | `docker compose up -d --wait`; container `giro-db` healthy, `select version()` = PostgreSQL 17.11 |
| Migrations / fluxo de dados | Validado (local) | `drizzle/0000_*.sql` revisado e aplicado só no Postgres local do Docker (`pnpm db:migrate`); criar, duplicidade, busca e custo total conferidos contra ele. Nenhum outro destino migrado |
| Autenticação | Validado (local), revisada em ciclos de code review (concorrência, UI, integração, sessão/cookie, testes, docs/migrations), achados corrigidos | Migration `0001` revisada e aplicada só no Postgres local; teste descartável (não mantido) cobriu cadastro, cookie, login, logout, expiração e bloqueio de segundo usuário; `pnpm start`: `/estoque` sem sessão = 307 para `/login`. Fontes: docs do Next 16.4.2 e Drizzle (Context7) |
| Descoberta de skills em sessão nova | Pendente | Abrir nova sessão neste diretório |
| Git hooks | Não instalados | Por padrão do toolkit |

Recursos temporários: clone do toolkit e scaffold em diretório de scratchpad (fora do repo). O servidor de teste foi encerrado.

## Atualização de segurança

O `pnpm audit` identificou vulnerabilidades no Next.js e nas ferramentas de desenvolvimento. O projeto passou a usar Next.js, `@next/env` e `eslint-config-next` 16.4.6. As dependências indiretas foram atualizadas no lockfile. O `@esbuild-kit/core-utils` usado pelo Drizzle Kit exige uma versão antiga do esbuild, por isso a substituição em `pnpm-workspace.yaml` se aplica apenas a esse pacote.

O `pnpm install --frozen-lockfile --offline` confirmou a instalação. Tanto `pnpm audit` quanto `pnpm audit --prod` passaram sem alertas. Fontes: [aviso do Next.js](https://github.com/advisories/GHSA-f3mh-rxg3-f5g2), [aviso do esbuild](https://github.com/advisories/GHSA-67mh-4wv8-2f99) e [configuração do pnpm](https://pnpm.io/settings#overrides).

## Pendências e próxima entrega

Decisões externas (em `PRODUCT.md`): fiado no MVP, taxas de cartão por bandeira/parcela vs. por venda, modelo de cobrança. Banco PostgreSQL de produção a provisionar.

Cadastro de estoque com busca por IMEI/S/N implementado (ver `docs/architecture.md`). Clientes (sem histórico, que depende de Vendas) implementado; próximo fluxo do MVP: venda. Autenticação simples implementada (ver `docs/architecture.md`): `/estoque` e `createStockItemAction` exigem sessão. Antes de expor o app, definir `CPF_ENCRYPTION_KEY` (com backup) no destino, aplicar as migrations até a `0002` e criar a conta única logo após o deploy (o cadastro fica aberto até existir um usuário).
