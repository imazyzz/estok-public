# Deploy (VPS + Coolify)

Imagem: `Dockerfile` na raiz (Node 24 Alpine, `next start`, usuário `node`, healthcheck em `/api/health`). Validada localmente: build, migrations em Postgres 17 limpo, `/api/health` 200 e container `healthy`.

## Variáveis (runtime)

| Variável | Valor |
|---|---|
| `DATABASE_URL` | URL **interna** do Postgres do Coolify |
| `CPF_ENCRYPTION_KEY` | `openssl rand -base64 32`; guarde backup, sem ela os CPFs ficam ilegíveis |
| `LOG_LEVEL` | `info` |

`DATABASE_URL_UNPOOLED` só é preciso em provedor com pooler (Neon). Nenhuma variável é usada no build.

## Banco no Coolify

1. Resources → New → Database → PostgreSQL 17. Deixe "Public" desligado.
2. Copie a **Postgres URL (internal)**. Mesmo servidor e mesma rede que a aplicação.
3. Agende backup na aba Backups do banco.

## Aplicação

1. New Resource → Application → repositório GitHub, branch `main`, build pack **Dockerfile**, porta **3000**.
2. Defina as variáveis acima e o domínio (HTTPS é obrigatório: o cookie de sessão é `secure`).
3. Deploy.

## Migrations (manual, depois do primeiro deploy e de cada migration nova)

No Coolify, aplicação → Terminal:

```bash
node scripts/migrate.mjs
```

Reveja o SQL novo em `drizzle/` antes. Não rode no build nem por request. Depois crie a conta única em `/cadastro`; o cadastro fica aberto até existir um usuário.

## Limites

Rate limit de login em memória: uma instância só.
