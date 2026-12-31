# Qualidade

## Comandos

| Comando | O que prova |
|---|---|
| `pnpm lint` | ESLint: presets Next/TypeScript, teto de 350 linhas, logger, fronteira de dados, guardas Drizzle |
| `pnpm typecheck` | `next typegen` + `tsc --noEmit` |
| `pnpm lint:rules` | Self-check das regras locais de `eslint-rules/` |
| `pnpm test` | Vitest (Node): autenticação, ambiente, logger, pool, dinheiro, datas, custo total, validação de IMEI/S/N, duplicidade, clientes e vendas (soma de pagamentos, baixa de estoque com banco mockado); sem credenciais |
| `pnpm build` | Build de produção Next |
| `pnpm check` | Todos acima em sequência; não conecta nem migra |

`pnpm test:db` roda os `*.db.test.ts` contra o Postgres local (`DATABASE_URL` e `CPF_ENCRYPTION_KEY` em `.env.local`, banco no ar): cria um banco descartável `giro_test_*`, aplica as migrations, testa e o remove; não faz parte de `pnpm check`, que segue sem banco.

Use `pnpm test <arquivo>` para teste escopado; `pnpm check` antes de concluir uma mudança.

## Regras de base

- TypeScript strict e presets oficiais do framework.
- Teto de 350 linhas e organização proporcional ao comportamento.
- Logger estruturado no servidor; dados não acessados diretamente pela apresentação.
- Guarda contra `update`/`delete` Drizzle sem `where`; revisão das queries/migrations.
- Validação de entradas e ambiente, erros sem segredos e testes de fronteiras relevantes.

## Estratégia de testes

Hoje (ver `pnpm test`): autenticação em `src/features/auth/*.test.ts` e `src/app/estoque/actions.test.ts`: scrypt, validação, limite de tentativas, expiração/logout de sessão, cadastro bloqueado após o primeiro usuário, action sem sessão; dinheiro em `src/lib/money.test.ts`, datas, custo total em `calc.test.ts`, validação Zod, colisão IMEI/S/N, fronteira de data e padrões de busca em `schema.test.ts`, criação e duplicidade em `service.test.ts`. A duplicidade é testada com o banco mockado (erro `23505` com o nome da constraint); a consulta de custos extras, a busca e o fluxo de autenticação (cadastro, login, logout, expiração) foram verificadas uma vez contra o Postgres local com teste descartável, não mantido no repositório. Clientes: validadores (CPF, telefone), schema Zod e padrões de busca, `service.test.ts` (SQL gerado via `PgDialect`, CPF nunca devolvido por inteiro, log sem CPF), `actions.test.ts` e `page.test.ts` (sessão, 404, redirect de busca por CPF); o `23505`, os `CHECK`s, o CPF cifrado no banco, a busca e o limite de 100 também rodam contra Postgres real em `service.db.test.ts` (`pnpm test:db`), e a revisão de acessibilidade de `/clientes` foi estática (sem leitor de tela). Vendas: `calc.test.ts` (centavos), `schema.test.ts` (soma de pagamentos igual ao total para mais e para menos, parcelas só no crédito, item repetido, desconto, garantia, data, ligação erro↔campo), `service.test.ts` (transação mockada: ordem trava→venda→baixa→itens→pagamentos, item vendido não grava nada, 23503), `actions.test.ts` (sem sessão não grava; só campos do formulário). Contra Postgres real, `service.db.test.ts` (`pnpm test:db`) cobre: venda mista em centavos, recusa de item vendido/reservado/inexistente sem gravar nada (inclui o item livre do mesmo pedido), três vendas simultâneas do mesmo IMEI (só uma vence), ordens opostas sem deadlock, soma errada, cliente inexistente, CHECKs e histórico do cliente. Esse teste achou um CHECK de parcelas que aceitava crédito sem parcelas (NULL passa em CHECK); corrigido antes da migration 0003 ser aplicada em qualquer banco. Busca global: `vendas/calc.test.ts` cobre `warrantyEndsOn` (virada de mês e ano, bissexto, garantia 0, 1825 dias) e `stock/trace.db.test.ts` (`pnpm test:db`) cobre item vendido (só id e nome do cliente, sem telefone/CPF), em estoque, venda sem cliente e item devolvido sem venda antiga; item com mais de uma venda não é tratado nos testes. Cancelamento: `cancel.test.ts` (transação mockada: ordem trava venda→lê itens→trava itens→devolve→marca, venda já cancelada ou inexistente não altera itens, id não UUID não abre transação, log só com code/constraint), `app/vendas/cancel-action.test.ts` (sem sessão não cancela; só `saleId` é repassado; falha vira mensagem genérica) e, contra Postgres real, `cancel.db.test.ts` (devolve itens a `in_stock` e mantém a venda no histórico com `canceledOn`; cancelar duas vezes; quatro cancelamentos simultâneos, só um vence; item recancelado e revendido não é afetado por novo cancelamento da venda antiga; cancelar × revender ao mesmo tempo; id inexistente) item fora de `sold` desfaz o cancelamento inteiro; item restaurado é achado por IMEI em estoque sem venda e a revenda mostra só a nova; e `trace.db.test.ts` (busca global ignora venda cancelada, mesmo mais recente). Sem teste do componente de confirmação (sem ambiente de DOM no Vitest). Testes de banco real versionados existem para Clientes, Vendas e a busca global; estoque e autenticação seguem sem eles, e E2E ainda não existe.

## Revisão após implementação ou correção

Ao concluir um ciclo de implementação ou correção, sugira de 3 a 8 ciclos posteriores de code review, proporcionais ao risco, com focos complementares e prompt de continuação. Revisões adicionais dependem de pedido do usuário.

## Dependências e entrega

`pnpm audit --prod`: sem vulnerabilidades. `pnpm audit` (com dev): 2 achados em ferramentas de desenvolvimento, sem correção aplicada (ver `docs/setup.md`). Checks são comandos explícitos; sem hooks Git.
