# Estok

> Nome da marca: Estok (design system em `docs/design.md`).

## Problema e objetivo

Quem vive de compra e venda (marketplaces, Instagram, loja física) controla estoque, custos e vendas em planilha, caderno ou WhatsApp. Não sabe o lucro real nem o valor parado em estoque, não rastreia aparelhos por IMEI/número de série quando surge problema, garantia ou dúvida de procedência, e tem dificuldade de registrar vendas com pagamento misto e troca de mercadoria.

Objetivo: dar a essa pessoa um registro simples e rápido de estoque, custos, clientes e vendas, com lucro real, valor parado e rastreio por IMEI/S/N.

## Público e papéis

Revendedores autônomos e pequenas lojas, especialmente de eletrônicos/celulares usados e seminovos. Usam majoritariamente o celular: interface mobile-first, rápida e simples.

Papéis: um usuário e uma loja por conta no MVP. Multiusuário fica para depois.

## Fluxos da versão inicial

1. **Estoque:** cadastrar produto com descrição, categoria, condição (novo/usado/seminovo), custo de aquisição, preço de venda pretendido, fotos opcionais, fornecedor/procedência e data de entrada. Dois tipos: item serializado (unidade única com IMEI e/ou número de série) e item por quantidade (acessórios). Status: em estoque, reservado, vendido, em reparo, devolvido.
2. **Custos extras por item:** frete, reparo, peça, taxa; somados ao custo total do item.
3. **Clientes:** nome, telefone e CPF opcional; histórico de compras por cliente.
4. **Venda:** cliente (ou "consumidor não identificado"), um ou mais itens, desconto e data. O item vendido muda de status. Garantia em dias registrada na venda.
5. **Pagamento misto:** N formas por venda (Pix, dinheiro, débito, crédito à vista ou parcelado com número de parcelas, troca de mercadoria). A soma das formas fecha o total da venda. Taxa de cartão opcional por forma, descontada no valor líquido.
6. **Troca:** o item recebido como parte do pagamento é cadastrado na hora, entra no estoque com custo igual ao valor abatido e fica vinculado à venda e ao cliente de origem.
7. **Busca global por IMEI/S/N:** retorna item, status, de quem foi comprado, para quem foi vendido, data e garantia.
8. **Painel:** custo total do estoque atual, valor potencial do estoque (preços pretendidos), faturamento realizado no período, lucro bruto realizado (venda líquida − custo total dos itens), número de vendas e ticket médio.

## MVP

Os oito fluxos acima, em ordem. Entregas concluídas (incluindo cancelamento de venda): cadastro de estoque (os dois tipos de item) com busca por IMEI/S/N; cadastro e listagem de clientes (nome, telefone, CPF opcional) com busca por nome/telefone e histórico de compras; custos extras por item (fluxo 2, também após o cadastro) e status manuais (em estoque, reservado, em reparo, devolvido; `sold` só muda por venda/cancelamento); venda (fluxos 4 a 6) com pagamentos mistos (Pix, dinheiro, débito, crédito com parcelas, troca de mercadoria), taxa de cartão percentual por forma (débito/crédito, 0–20%, 2 casas) e valor líquido, lista `/vendas`, cancelamento que devolve os itens ao estoque; painel (fluxo 8) em `/`; busca global por IMEI/S/N (fluxo 7) em `/estoque`, com comprador, data da venda e garantia dos itens vendidos.

## Fora de escopo

Integração com marketplaces, emissão de nota fiscal, crediário/contas a receber, controle de caixa, app nativo, multi-loja, relatórios avançados, multiusuário.

## Requisitos

- Moeda BRL, idioma pt-BR, fuso America/Fortaleza.
- Valores monetários armazenados em centavos (inteiros).
- Cancelamento/devolução de venda devolve os itens ao estoque. Troca recebida em venda cancelada exige decisão manual.
- LGPD: coletar só os dados mínimos de cliente; CPF é opcional.
- Autenticação simples (um usuário, uma loja por conta).
- Mobile-first, acessível (teclado, foco visível, contraste).

## Restrições e decisões técnicas

- Next.js 16 (App Router), TypeScript strict, Tailwind 4, pnpm, Node 24.
- Persistência: Drizzle ORM + PostgreSQL (`pg`), padrão do toolkit; sem exceção.
- Dinheiro em inteiros (centavos); parcelas e taxas calculadas com aritmética inteira e arredondamento definido em teste.
- Detalhes em `docs/architecture.md` e `docs/setup.md`.

## Hipóteses e pendências

Hipóteses reversíveis:

- Autenticação simples = e-mail/senha com sessão no servidor (banco). Implementada: cadastro só enquanto não houver usuário, sessão de 7 dias, sem recuperação de senha por e-mail (esquecer a senha exige intervenção manual no banco). Mecanismo e fonte em `docs/architecture.md`.
- Fotos de item: armazenamento ainda não definido; começam opcionais e fora da primeira tarefa.
- Clientes: telefone BR obrigatório e CPF opcional (validado, único e gravado cifrado; exibido mascarado); sem e-mail, endereço ou data de nascimento (LGPD, dados mínimos). Sem edição/exclusão de cliente ainda.
- Venda (fluxo 4), assumido no mínimo: cliente opcional (“consumidor não identificado”), um ou mais itens com preço digitado por item (sugerido = preço pretendido × quantidade), desconto único na venda, data (não futura), garantia em dias (0–1825) e pagamentos em Pix, dinheiro, débito ou crédito (1–12 parcelas). **Sem fiado:** a soma dos pagamentos tem de igualar o total (crediário segue fora do escopo). Item por quantidade pode ser vendido em parte (estoque mostra unidades restantes; histórico mostra a quantidade por linha). Só itens `in_stock` podem ser vendidos. Sem edição nem estorno parcial.
- Busca global (fluxo 7), assumido no mínimo: a busca de `/estoque` mostra, só para itens `sold`, comprador (nome com link para `/clientes/[id]`, ou “Consumidor não identificado”), data da venda e garantia; “de quem foi comprado” é o fornecedor já cadastrado. Fim da garantia = data da venda + dias de garantia (0 dias = “sem garantia”). Item com mais de uma venda mostra a mais recente **não cancelada** (venda cancelada nunca aparece na busca). O resultado traz do cliente apenas id e nome (nunca telefone ou CPF). Sem busca exata nem filtros novos.
- Histórico de compras do cliente: `/clientes/[id]` lista as últimas 50 compras (itens com IMEI/S/N, pagamentos, desconto, garantia), incluindo as canceladas, marcadas “Cancelada em DD/MM/AAAA”.
- Taxa de cartão (fluxo 5): percentual digitado por forma de pagamento (débito/crédito), 0–20% com 2 casas, arredondada para cima na metade em centavos; pagamentos somam o total bruto; valor líquido = total − taxas.
- Troca (fluxo 6): só item serializado; entra em estoque como `in_stock` com custo igual ao valor abatido e preço pretendido informado; vários itens de troca por venda; ligado à venda e ao cliente (origem = nome do cliente). Cancelar a venda não mexe no item recebido: aviso de decisão manual.
- Painel (fluxo 8): estoque atual = disponível, reservado e em reparo; período padrão = mês corrente até hoje (`?de=&ate=`, máx. 366 dias); faturamento bruto inclui o crédito de troca; lucro bruto = faturamento − taxas − custo congelado na venda (`sale_items.cost_cents`). Vendas canceladas ficam fora.
- Cancelamento de venda, assumido no mínimo: botão “Cancelar venda” em cada venda não cancelada do histórico, com confirmação explícita (não há tela de venda sem cliente; essas vendas só são alcançáveis pela busca e não têm ação de cancelar ainda). Cancelar devolve todos os itens a `in_stock` e guarda a data (America/Fortaleza); é total e irreversível (sem cancelar parcialmente nem “descancelar”; para vender de novo, registre outra venda). Venda já cancelada é recusada. Troca ainda não existe, então não há troca recebida a tratar; quando existir, a decisão manual do critério abaixo precisa ser feita no mesmo ciclo.

Decisões pendentes (não inventar resultado):

| Decisão | Impacto | Próximo passo |
|---|---|---|
| Venda a prazo/fiado entra no MVP? | Hoje "crediário/contas a receber" está fora do escopo; fiado exigiria saldo em aberto por venda. | Assumido **não** na venda entregue (pagamentos fecham o total); decidir antes de qualquer saldo em aberto. |
| Modelo de cobrança (assinatura, gratuito no início etc.) | Afeta limites por conta e eventual integração de pagamento. | Decisão de negócio; não bloqueia o fluxo de estoque. |

## Critérios de aceitação

- Cadastrar item serializado exige ao menos IMEI ou S/N; duplicidade de IMEI/S/N na loja é rejeitada.
- Cadastrar item por quantidade registra quantidade e custo unitário.
- Busca por IMEI/S/N encontra o item (status, origem, destino, data, garantia quando houver).
- Valores exibidos em R$ e persistidos em centavos; sem erro de ponto flutuante.
- Venda só fecha quando a soma das formas de pagamento iguala o total.
- Cancelar venda devolve itens ao estoque (entregue); troca recebida em venda cancelada permanece no estoque e a venda exibe aviso para decisão manual (entregue).
- Painel confere com os dados cadastrados (custos, valor potencial, faturamento, lucro, ticket médio).

## Próxima entrega

Os oito fluxos do MVP estão entregues. Candidatos: edição/exclusão de cliente, venda parcial de item por quantidade, fotos, fiado, multiusuário (ver decisões pendentes).

## Manutenção

Atualize este documento quando objetivo, escopo, restrições ou critérios de aceitação mudarem. Decisões técnicas e evidências ficam em `docs/architecture.md` e `docs/setup.md`.
