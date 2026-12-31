# Design e acessibilidade

## Direção

Público: revendedores que usam o celular, muitas vezes em movimento. Idioma pt-BR, moeda BRL. Mobile-first: telas de uma coluna, alvos de toque grandes, formulários curtos, busca à mão. Tom sóbrio e direto.

Telas implementadas:

- `/` (Painel): estoque atual e métricas de um período (`?de=&ate=`); destino de login/cadastro.
- `/estoque`: busca por IMEI, S/N, descrição ou categoria (`?q=`) com filtro de status (`?status=`), lista com aviso “Mostrando 100 de N” quando trunca, cadastro de item. Item vendido mostra “Vendido em DD/MM/AAAA para <cliente com link> · garantia N dias, até DD/MM/AAAA” ou “Consumidor não identificado” e “sem garantia”.
- `/estoque/[id]`: detalhe, custos (adicionar; remover com confirmação inline, só em item não vendido) e troca de status.
- `/clientes` (formulário, lista, busca) e `/clientes/[id]` (detalhe com histórico de compras e cancelamento de venda).
- `/vendas` (histórico) e `/vendas/nova` (registro de venda).
- `/login` e `/cadastro`.

Todas as telas com dados têm `error.tsx` (raiz, `/estoque`, `/estoque/[id]`, `/clientes`, `/clientes/[id]`, `/vendas`); `loading.tsx` existe em `/estoque/[id]`, `/clientes`, `/clientes/[id]` e `/vendas`.

## Navegação

`src/components/app-nav.tsx` (server, só presença do cookie) entrega o menu de `nav-links.tsx` (client): Painel, Estoque, Clientes, Vendas, Nova venda e Sair. No desktop (md+) é uma lateral fixa de 15rem; no celular, barra superior com logo e Sair mais barra inferior de 5 abas (padding inferior no `body` com a safe-area, via `has-[[data-app-nav]]`; `viewport-fit=cover`). No celular o item ativo leva também um filete superior, além da cor. O link da tela atual leva `aria-current="page"` (o mais específico vence: `/vendas/nova` marca só “Nova venda”; `/estoque/<id>` marca “Estoque”). O menu não aparece em `/login` nem `/cadastro`. Após login/cadastro o destino é `/`.

## Sistema existente

Marca Estok. Fonte de verdade: Estok Design System (claude.ai/artifact/Spica9yjrKE9r6UrM38cfz). Tokens de cor, claro/escuro, em `src/app/globals.css` (`:root` + `@theme inline`; classes `bg-surface`, `text-ink-muted`, `bg-brand`, `border-border-strong`, `bg-accent`…). Fontes Schibsted Grotesk e IBM Plex Mono (IMEI/S/N) via `next/font` em `src/app/layout.tsx`. Logo em `src/components/logo.tsx` (SVG com tokens) e `src/app/icon.svg`. Âmbar (`accent`) só para previsão (lucro potencial); status leva sempre palavra além da cor. Helper `cn` em `src/lib/utils.ts`. Sem biblioteca de componentes.

Login e cadastro usam `src/app/(auth)/auth-shell.tsx` (painel da marca a partir de lg, formulário à direita). O painel (`/`) tem atalhos (Cadastrar item, Nova venda), filtro de período, KPIs, divisão do faturamento (custo, taxas, lucro) e estoque atual com lucro potencial; a margem é calculada em pontos-base (`shareBasisPoints`).

## Interação

Use HTML semântico, navegação por teclado, foco visível e contraste adequado. Dê nome a controles e campos. Erros de validação ficam junto do campo; operações assíncronas exibem espera e resultado e bloqueiam envio duplicado. Respeite movimento reduzido.

Padrão de formulário: `noValidate` (sem balões nativos), validação Zod no servidor com mensagens pt-BR junto do campo (`aria-invalid` + `aria-describedby`), foco no primeiro erro ou no aviso, `role=status`/`alert`, envio duplicado bloqueado (`aria-disabled`). Vale para auth, clientes, estoque (`stock-form`, `item-forms`); `required` fica só como dica semântica. A busca de `/estoque` e o filtro de período do Painel são GETs de consulta, sem validação própria.

Formulário de cliente (`src/app/clientes/client-form.tsx`) segue o mesmo padrão (`noValidate`, erro por campo, foco no primeiro erro, `role=status` na espera e no sucesso, dicas ligadas por `aria-describedby`). CPF aparece sempre mascarado.

Venda (`src/app/vendas/sale-form.tsx`): uma coluna; itens em estoque como caixas de seleção (alvo ≥ 44px) que revelam o campo de preço; formas de pagamento em blocos repetíveis (até 6), parcelas só no crédito; resumo `<output>` com Total · Pago · Falta atualizado ao digitar. Erros junto do campo (`price_<id>`, `payAmount_<n>`…); o erro da soma fica no grupo “Pagamento”, o de item indisponível no grupo de itens. Foco no primeiro erro, `role=status` no sucesso, envio duplicado bloqueado. Seleção e pagamentos são estado do cliente e sobrevivem a erro; sucesso limpa tudo. Sem revisão com leitor de tela nem `web-design-guidelines` ainda.

Formulários de auth (`src/app/(auth)/auth-form.tsx`): `noValidate` com erros do servidor em pt-BR ligados por `aria-describedby`/`aria-invalid`, foco no primeiro erro, estado de espera anunciado em `role=status`, `autocomplete` correto e senha nunca devolvida ao formulário.

Cancelar venda (`src/app/clientes/cancel-sale.tsx`): botão “Cancelar venda” (alvo ≥ 44px) em cada venda ativa do histórico abre uma confirmação inline em vermelho (“Os itens voltam ao estoque. Não dá para desfazer.”) com “Sim, cancelar venda” e “Voltar”; espera anunciada em `role=status`, erro em `role=alert` com foco, envio duplicado bloqueado (`aria-disabled`, também em “Voltar”); o botão de abrir leva `aria-label` com data e total da venda; o foco vai para a pergunta ao abrir, volta ao botão em “Voltar” e vai para o título “Histórico de compras” quando a venda cancelada sai da lista. Venda cancelada mostra a marca “Cancelada em DD/MM/AAAA”, sem botão. Sem revisão com leitor de tela nem teste de DOM do foco.

## Layout e revisão

Base em celular; ampliar para desktop com breakpoints do Tailwind. Estados a cobrir por tela: vazio, carregando, erro. Valores em R$ com `Intl.NumberFormat("pt-BR")`. Revisão com `web-design-guidelines` ainda não feita em `/estoque`, `/` e no menu; em `/clientes`, só revisão estática de código (sem leitor de tela).

## Manutenção

Mudanças visuais atualizam tokens/componentes e esta orientação quando a regra mudar. Use `web-design-guidelines` nas revisões de UI.
