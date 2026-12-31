# Revisão do rebranding Estok (4 ciclos)

Escopo: branch `next-project-bootstrap-setup`, mudanças não commitadas. Contrastes calculados com a fórmula WCAG 2.x. Verificação final: `pnpm check` passa (32 arquivos, 275 testes). Layout em tela pequena, Safari iOS e `*.db.test.ts` não foram verificados.

## Ciclo 1: contraste e estados

| Sev. | Local | Achado e evidência | Situação |
|---|---|---|---|
| média | `::placeholder` (vendas, clientes, estoque) | Preflight pinta o placeholder em `currentcolor` a 50%: 3,27:1 no claro | Corrigido: `globals.css` usa `ink-muted` (7,09:1) |
| baixa | formulários | Nenhum estilo para `aria-invalid`; borda seguia neutra | Corrigido: borda `danger` em `globals.css` |
| baixa | botões `aria-disabled:opacity-60` | Primário 3,01:1 no claro; estado transitório com texto "Salvando…" | Aceito |
| baixa | cartões de lista | `border` sobre `surface`: 1,40:1; decorativo | Aceito |
| baixa | `cancel-sale.tsx:49` | Sem token `on-danger`; usa `surface-raised` (6,54:1) | Aceito |

Sem cores fixas nem tokens inexistentes; os pares de token passam de 4,5:1 nos dois temas.

## Ciclo 2: acessibilidade do menu e de login/cadastro

| Sev. | Local | Achado e evidência | Situação |
|---|---|---|---|
| baixa | `layout.tsx` | Barra inferior (4rem + 1px + safe-area) maior que `pb-16` | Corrigido |
| baixa | `layout.tsx` | Sem `viewport-fit=cover`, `env(safe-area-inset-bottom)` vale 0 | Corrigido: `viewport` exportado |
| baixa | `nav-links.tsx` | Aba ativa no celular distinguida só pela cor | Corrigido: filete superior e `font-semibold` |
| baixa | `nav-links.tsx` | Link do logo no celular com cerca de 28px | Corrigido: `min-h-11` |
| baixa | `layout.tsx` | Foco podia ficar sob a barra fixa | Corrigido: `scroll-pb-24` |
| baixa | `auth-shell.tsx` | `h2` do painel de marca antes do `h1` no DOM | Corrigido: painel (decorativo, `aria-hidden`) depois do `main`, ordem visual por CSS |
| baixa | `nav-links.tsx` | Nav depois do conteúdo na ordem de foco no celular; sem skip link | Aceito |

"Sair" duplicado: sem problema, uma das duas instâncias fica em `display:none`.

## Ciclo 3: painel

| Sev. | Local | Achado e evidência | Situação |
|---|---|---|---|
| média | `dashboard.tsx` | "Sem vendas" aparecia com vendas de faturamento zero (1 venda, receita 0, custo 5000) | Corrigido: estado vazio usa `period.sales` |
| média | `dashboard.tsx` | Prejuízo: receita 10000, custo 12000, taxas 500 somava 105% e distorcia a barra | Corrigido: base é o maior entre faturamento e custo + taxas; aviso de prejuízo |
| baixa | `dashboard.tsx` | Sinal misto (`-` e `−`) | Corrigido: `pct` e valores usam `−` |
| baixa | `calc.ts` | `shareBasisPoints(-1, 20000)` devolvia `-0` | Corrigido; teste adicionado |
| baixa | `calc.test.ts` | Faltavam prejuízo, faturamento zero e parte maior que o todo | Corrigido |
| baixa | `dashboard.tsx` | Percentuais arredondados podem somar 100,1% | Aceito |

## Ciclo 4: integração

| Sev. | Local | Achado e evidência | Situação |
|---|---|---|---|
| média | `docs/design.md` | Afirmava `loading.tsx` na raiz e em `/estoque`; não existem | Corrigido |
| média | `docs/design.md` | "Ações rápidas"; o código tem dois atalhos | Corrigido |
| baixa | `README.md` | "Nome provisório" | Corrigido |
| baixa | `AGENTS.md` | Título `# Giro` | Corrigido |
| baixa | `package.json`, cookie `giro_session`, `docker-compose.yml`, `docs/setup.md` | Nome interno antigo, invisível ao usuário; renomear o cookie invalida sessões | Mantido |

Tokens de `globals.css` batem com o Estok Design System (19 cores, sombra, raios, fontes). Não definidos no CSS: `radius-full`, `touch-target` e `space-*`, sem uso quebrado.
