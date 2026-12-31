# Estok

Estok helps independent electronics resellers track each device from purchase
to resale and see how repairs, card fees, and trade-ins affect gross profit.

![Estok dashboard showing R$ 650 in gross profit and a trade-in worth R$ 900 in stock](docs/readme/dashboard.png)

## What did the shop earn on a R$ 2,400 sale?

A customer buys a used Galaxy S23, pays R$ 1,500 by debit card, and trades
in a Galaxy A54 for the remaining R$ 900. Estok records both payments,
marks the S23 as sold, and adds the A54 to inventory.

| Vendas · Sales history | Estoque · Inventory |
| --- | --- |
| ![Sale with a R$ 30 debit fee, R$ 900 trade-in, and 90-day warranty](docs/readme/receipt.png) | ![The A54 is in stock at a cost of R$ 900 and the S23 is marked as sold](docs/readme/stock.png) |

The shop bought the S23 for R$ 1,600 and spent R$ 120 on repairs. The
2% card fee applies only to the R$ 1,500 debit payment.

| Sale breakdown | Amount |
| :--- | ---: |
| Sale price including trade-in credit | R$ 2,400 |
| Card fee | −R$ 30 |
| Purchase and repair costs | −R$ 1,720 |
| **Gross profit** | **R$ 650** |

The trade-in credit sets the A54’s acquisition cost. Its asking price of
R$ 1,250 leaves **R$ 350 in potential profit**. The dashboard keeps this
estimate separate from the profit on the S23.

## System design

One Next.js application handles checkout and reporting. The
[Server Action](src/app/vendas/actions.ts) checks the session on every
submission. The [sale service](src/features/vendas/service.ts) validates
the payment split in integer cents before opening a PostgreSQL transaction.

![Sale flow from React through Next.js to PostgreSQL. A successful sale adds the A54 to stock. A duplicate trade-in IMEI rolls back the sale.](docs/readme/system-design.png)

**What if two people try to sell the same S23?** The service locks stock
rows in ID order with `SELECT FOR UPDATE`. The second checkout waits, then
checks availability again. If the first sale commits, the second checkout
finds the phone sold. The [PostgreSQL tests](src/features/vendas/service.db.test.ts)
cover this race and a duplicate trade-in IMEI.

**How does the dashboard avoid double counting?** Each sale item stores
its cost at checkout. Joining the S23 directly to both payments would count
its R$ 1,720 cost twice. The [dashboard query](src/features/painel/service.ts)
totals costs and fees separately before joining them to each sale.

## Run locally

Use Node.js 24, pnpm 12, Docker Compose, and OpenSSL. The included
[Compose file](docker-compose.yml) runs PostgreSQL 17 on `127.0.0.1:5432`.

1. From a fresh clone, install dependencies and start the database.

   ```sh
   pnpm install --frozen-lockfile
   docker compose up -d --wait
   cp .env.example .env.local
   openssl rand -base64 32
   ```

2. In `.env.local`, set `DATABASE_URL` to
   `postgres://giro:giro@127.0.0.1:5432/giro` for local development.
   Paste the generated value into `CPF_ENCRYPTION_KEY`. Keep a private
   backup of this key to read encrypted Brazilian taxpayer IDs (CPF).
3. Confirm the database URL points to your local container. Leave
   `DATABASE_URL_UNPOOLED` empty, then apply the migrations and start Estok.

   ```sh
   pnpm db:migrate
   pnpm dev
   ```

4. Open [local registration](http://localhost:3000/cadastro) and create the
   shop account with a password of at least 10 characters. Registration
   closes after the first account. Return through [sign-in](http://localhost:3000/login).

## Reproduce the sale

Start with empty inventory. The interface uses Brazilian Portuguese and a
decimal comma. Keep the default dates for this example.

1. In **Estoque** (inventory), choose **Serializado** (serialized). Enter
   `Galaxy S23 · 128 GB`, category `Celular` (phone), condition `Usado`
   (used), serial number `DEMO-S23`, and supplier `Loja Demo`. Enter
   `1600,00` for acquisition cost, `120,00` for **Reparo** (repair), and
   `2400,00` for the asking price. Select **Cadastrar item** (save item).
2. In **Nova venda** (new sale), select the S23 and set the warranty to
   90 days. Choose **Débito** (debit card), enter `2` for the fee percentage
   and `1500,00` for the payment.
3. Select **Adicionar forma de pagamento** (add payment method), then
   **Troca** (trade-in). Enter `900,00` as credit. Add `Galaxy A54 · 128 GB`
   with category `Celular`, condition `Usado`, serial number `DEMO-A54`,
   and asking price `1250,00`. Select **Registrar venda** (record sale).
4. Check **Vendas** (sales) for the payment split. Search for `DEMO-A54`
   in **Estoque** to find the trade-in. Open **Painel** (dashboard) and
   look for `R$ 650,00` under **Lucro bruto** (gross profit).

Estok also supports partial sales of accessory lots, customer purchase
history, and device lookup by IMEI or serial number. Each installation
serves one shop with one account. Staff roles and multiple stores are
outside the [product scope](PRODUCT.md).

## Checks and documentation

Run `pnpm check` for linting, type checks, local rule checks, unit tests,
and the production build. Run `pnpm test:db` against local PostgreSQL with
permission to create and drop temporary test databases.

The app uses Next.js App Router, React, TypeScript, Tailwind CSS, and
Drizzle ORM. The project guides are in Portuguese.

[Local setup](docs/onboarding.md) · [Architecture](docs/architecture.md) ·
[Design](docs/design.md) · [Quality checks](docs/quality.md) ·
[Deployment](docs/deploy.md) · [Setup notes](docs/setup.md) ·
[Agent instructions](AGENTS.md)
