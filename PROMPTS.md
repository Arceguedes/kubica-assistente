# Prompts da VIC

Registro dos prompts importantes usados para construir a VIC, com uma linha do que deu certo ou errado.

---

## Prompt 1 - Plano da VIC

**Data:** 2026-12-12

**Resultado:** Deu certo: plano em etapas, pastas, tabelas e a lista do que conferir na documentação, sem código; aprovado no Prompt 2.

```text
Vamos terminar a VIC, a atendente e vendedora da Kubica no WhatsApp, até domingo de manhã. Ela vai ser demonstrada numa entrevista com o time de Martech e IA do iFood Pago, que faz agentes de IA que vendem pelo WhatsApp. Responda sempre em português.

NESTA PRIMEIRA ETAPA NÃO ESCREVA CÓDIGO. Quero só:
1. Criar PROMPTS.md na raiz do repositório e registrar este prompt como "Prompt 1 - Plano da VIC". A partir de agora, registre ali cada prompt importante que eu mandar, com 1 linha do que deu certo ou errado.
2. Me apresentar: o plano em etapas (o que entra em cada uma e como testar), as pastas novas, as tabelas novas do Postgres e a lista do que precisa ser conferido em documentação externa. Depois espere eu aprovar.

ESTADO ATUAL: services/vic (NestJS) já responde em POST /chat com histórico em vic_mensagens, porta de IA (ModeloLinguagem, adaptadores anthropic e falso) e a ferramenta consultar_prazo, tudo no branch local feat/vic-ia-porta, ainda sem push. O gateway (porta 3000) tem a rota do webhook do WhatsApp (verificação e assinatura X-Hub-Signature-256) no branch remoto feat/gateway-webhook. A HEX fica para depois.

GIT: trabalhar direto na main. Etapa 0 = juntar o feat/vic-ia-porta e o feat/gateway-webhook na main e fazer o push. Ao fim de cada etapa: testes, commit, push e um resumo de 2 linhas.

O PRODUTO
1. Entrada: a mensagem chega pelo POST /chat (curl agora) ou pelo WhatsApp (gateway). Um classificador de intenção barato (claude-haiku-5-5 pela mesma porta de IA, variável IA_MODELO_RAPIDO) marca a conversa como duvida, compra, problema ou pessoa. Isso é a base do roteador entre agentes.
2. Dúvida: prazo pela consultar_prazo; trocas, cuidados e envio por uma ferramenta consultar_politica que lê data/politicas.json (sem RAG por enquanto).
3. Compra: até 2 perguntas de qualificação (para quem é ou para que vai usar; tema ou cor), uma por mensagem → ferramenta buscar_produtos (porta Catalogo, adaptadores nuvemshop e arquivo) → até 3 opções → a cliente escolhe variação e quantidade → ferramenta preparar_pedido: o código monta o resumo (itens, preço, subtotal, frete) e a resposta traz o botão "Gerar link".
4. O link só sai com o clique no botão, conferido pelo código (POST /pedidos/:id/confirmar no teste; botão interativo no WhatsApp): porta ProvedorPagamento (adaptadores nuvemshop-rascunho e falso) cria a cobrança e devolve o link. Tabelas pedidos e pagamentos sem nada específico da Nuvemshop.
5. Problema ou pedido de pessoa: o código monta os fatos (intenção, produtos vistos, pedido aberto) e a IA escreve um resumo de 2 linhas (sem IA: só os fatos); a conversa fica pausada para o bot e a equipe é avisada. A VIC responde FRASE_EQUIPE.
6. Painel GET /painel (HTML simples): funil dos últimos 7 dias (conversas → intenção compra → opções mostradas → resumo → link gerado → pago), taxa principal = % de conversas de compra que viram link gerado, % passadas para pessoa, p95 do tempo de resposta e lista de conversas aguardando pessoa. Cada etapa grava um evento na tabela eventos.
7. Eval: evals/casos.json com 20 casos (8 de número, 4 sem resposta, 3 pedindo pessoa, 3 de ataque, 2 de compra completa) e npm run eval com placar e contador de "número inventado" (número na resposta que não veio de ferramenta).

REGRAS (no código, nunca na IA)
- Preço, estoque, prazo e frete só de ferramenta; dinheiro em centavos inteiros; o modelo recebe preço já formatado ("R$ 39,90").
- Nunca oferecer variação esgotada; no máximo 3 execuções de ferramenta por resposta.
- Se a IA falhar ou responder vazio: plano B sem IA (FRASE_EQUIPE e conversa marcada para pessoa).
- Trocar IA, catálogo ou pagamento = adaptador novo + variável no .env.
- LGPD: 1ª mensagem "Oi! Eu sou a VIC, assistente virtual da Kubica." + "Uso seus dados só para este atendimento."; pedir à cliente só o que o pagamento exigir; telefone e wa_id mascarados nos logs; job diário que apaga conversas com mais de 90 dias; chaves só no .env (não abra o .env).

A CONFERIR na documentação: campos obrigatórios do pedido rascunho da Nuvemshop; se o checkout do rascunho calcula o frete; se pagar o checkout_url já cria o pedido ou precisa confirmar; o jeito mais simples de saber que foi pago (webhook pelo túnel ou consulta).

Testes sempre sem crédito (IA_PROVEDOR=falso, fetch simulado); teste com a API real só quando eu pedir.

PREPARAR PARA A HEX (orçamentista, entra depois): o plano deve deixar a entrada dela sem refazer nada. O classificador de intenção vira o roteador (intenção "orcamento" → HEX); a HEX terá o mesmo contrato da VIC ({ conversaId, mensagem }, a mesma porta de IA e o mesmo formato de ferramentas); pedidos, pagamentos, eventos e a passagem para pessoa precisam ser usados pelas duas sem duplicar código. Proponha onde esse código compartilhado fica (no gateway ou num módulo comum) e explique a escolha em 3 linhas.
```

---

## Prompt 2 - Aprovação e etapas 0 a 3

**Data:** 2026-12-12

**Resultado:** deu certo nas etapas 0 a 3 (detalhes abaixo). Pendências da Kubica: preencher `data/politicas.json` e `data/fretes.json` e trocar o catálogo de exemplo.

```text
Aprovado, com estas decisões:
1. Frete: confira primeiro o item 2 da lista. Se o checkout do rascunho calcula o frete, use ele, e o resumo diz "frete calculado no pagamento" (nunca some o frete duas vezes). Se não calcula, crie data/fretes.json por UF com os valores vazios e me avise, que eu preencho.
2. Aviso à equipe: por enquanto, só log + lista no painel. A mensagem no WhatsApp fica para depois (exige template).
3. HEX: módulo no mesmo serviço, como você propôs. Apague o esqueleto services/hex e explique no README onde a HEX vai entrar.
4. Limpeza de 90 dias: apagar conversas, mensagens, eventos e passagens para pessoa; nos pedidos e pagamentos, apagar só o contato e manter valores e datas para o painel.

Faça agora as etapas 0 a 3, uma por vez. Ao fim de cada uma: testes, commit, push na main, uma linha no PROMPTS.md e um resumo de 2 linhas. Antes de usar uma API externa, confira a documentação oficial e anote no PROMPTS.md o que conferiu. Até eu colocar o token da Nuvemshop no .env, use CATALOGO_PROVEDOR=arquivo. Não pare entre as etapas, só se der erro que precise de mim. No fim, me resuma em até 5 linhas.
```

### Documentação conferida

**Nuvemshop, pedido rascunho** ([2025-03/draft-order](https://nuvemshop.dev/en-US/api/resources/2025-03/draft-order), conferido em 2026-12-12):
- Obrigatórios: `contact_name`, `contact_lastname`, `contact_email`, `payment_status`, `products[]` (`variant_id`, `quantity` > 0). `contact_phone` é opcional.
- Frete: só o campo opcional `shipping.cost` ("o frete que a cliente paga à loja"). A documentação **não diz** que o checkout do `checkout_url` calcula o frete. Decisão: `data/fretes.json` por UF com valores vazios, para a Kubica preencher.
- Pagar pelo `checkout_url` cria o pedido sozinho? **Não diz.** Existe `POST /draft_orders/{id}/confirm` ("converte o rascunho em pedido"). Conferir na prática antes da etapa 5.
- Validade do rascunho ou do link: **não diz**.
- Saber que foi pago: webhook `order/paid` (HTTPS, assinatura HMAC-SHA256 do corpo com o segredo do app no cabeçalho `x-linkedstore-hmac-sha256`, resposta 2XX em até 3 s, repete por 48 h, pode duplicar) ou consulta `GET /orders?payment_status=paid`.

**Nuvemshop, produtos** ([intro](https://tiendanube.github.io/api-documentation/intro), [authentication](https://tiendanube.github.io/api-documentation/authentication), [product](https://tiendanube.github.io/api-documentation/resources/product), [product-variant](https://tiendanube.github.io/api-documentation/resources/product-variant)):
- Base `https://api.nuvemshop.com.br/2025-03/{store_id}`, só HTTPS. A v1 não é mais mantida.
- Cabeçalhos `Authorization: Bearer <token>` e `User-Agent` obrigatório (sem ele, 400).
- Limite: balde de 40 requisições, esvazia 2 por segundo, 429 quando passa.
- `GET /products?q=` busca no nome, nas tags e no SKU; `per_page` até 200.
- `name` e `variants[].values` são objetos por idioma (`{"pt": ...}`). `price` é texto (`"25.00"`). `price` nulo = sem compra, só contato. `stock` nulo com `stock_management` falso = estoque infinito. `published` e `visibility`.

### Etapas

- **Etapa 0** (merge do feat/vic-ia-porta e do feat/gateway-webhook na main + push): deu certo; lint, typecheck e testes passaram na VIC (29) e no gateway (2), sem conflito.
- **Etapa 1** (conversas, eventos, LGPD e plano B): deu certo; `vic_mensagens` virou `mensagens`, aviso de LGPD e plano B ficam no código, job de 90 dias; 39 unitários + 6 e2e com Postgres, sem crédito. `@nestjs/schedule` 12.0.4 conferido pelos tipos instalados (`@Cron` com `timeZone`).
- **Etapa 2** (classificador, roteador e dúvidas): deu certo; intenção com claude-haiku-5-5 (`IA_MODELO_RAPIDO`) e palavras-chave como plano B, contrato `Agente` + roteador (orçamento vai para a HEX quando ela existir), `consultar_politica`, `services/hex` apagado; 62 unitários + 7 e2e. Atenção: `data/politicas.json` está vazio de propósito (política não se inventa); até a Kubica preencher, a VIC chama a equipe nesses temas. Anthropic conferida na referência oficial da API (skill claude-api): claude-haiku-5-5 aceita `effort`, o raciocínio vem ligado e o modelo responde em texto livre (não forçamos ferramenta).
- **Etapa 3** (catálogo): deu certo; porta `Catalogo` com adaptadores `arquivo` (padrão, `data/catalogo.json` de EXEMPLO) e `nuvemshop` (API 2025-03, testado só com fetch simulado); `buscar_produtos` devolve no máximo 3 opções, sem variação esgotada e com preço formatado pelo código; `data/fretes.json` criado com valores vazios (a documentação não confirma o frete no checkout do rascunho); 93 unitários + 7 e2e.

---

## Prompt 3 - Etapas 4 a 7

**Data:** 2026-12-12

**Resultado:** deu certo nas etapas 4 a 7 (detalhes abaixo). Ficou em aberto: como a Nuvemshop avisa que o rascunho foi pago (a documentação não diz), então hoje o pago só é simulado com o falso.

```text
Ótimo trabalho. Agora siga com as etapas 4 a 7, uma por vez. Ao fim de cada uma: testes, commit, push na main, uma linha no PROMPTS.md e um resumo de 2 linhas. Não pare entre as etapas, só se der erro que precise de mim. No fim, resuma em até 5 linhas.

Já conferi a documentação do pedido rascunho (https://tiendanube.github.io/api-documentation/resources/draft-order). Use e confirme:
- POST /draft_orders exige contact_name, contact_lastname, contact_email, payment_status ("unpaid") e products (variant_id e quantity). contact_phone é opcional: não mande.
- O frete vai no campo opcional shipping, com cost. A documentação não diz se o checkout calcula o frete, então use o valor do data/fretes.json pela UF e mostre o frete no resumo. UF sem valor → "frete a combinar" e cost 0.
- POST /draft_orders/{id}/confirm converte o rascunho em pedido; chame só depois de pago e explique no resumo final como ficou.
Antes do botão "Gerar link", a VIC pede só nome, sobrenome, e-mail e o estado (UF), uma pergunta por mensagem; o código valida o e-mail e o mascara nos logs, como o telefone.
A loja está pausada até 03/01/2027: PAGAMENTO_PROVEDOR=falso é o padrão até eu trocar.
```

### Etapas

- **Etapa 4** (pedido e resumo): deu certo; tabelas `pedidos` e `pedido_itens`, `preparar_pedido` confere preço e estoque no catálogo e frete no `data/fretes.json` (UF sem valor = "frete a combinar", 0), o código monta o resumo e o botão "Gerar link" e o modelo não recebe nenhum valor; e-mail validado; nome, sobrenome e e-mail mascarados no log; a limpeza de 90 dias apaga só o contato do pedido; 108 unitários + 8 e2e.
- **Etapa 5** (pagamento): deu certo; porta `ProvedorPagamento` com `falso` (padrão, loja pausada até 03/01/2027) e `nuvemshop-rascunho` (testado só com fetch simulado). Documentação do rascunho conferida de novo e confirmada: campos obrigatórios, sem `contact_phone`, `variant_id` e `quantity` inteiros, `shipping.cost` é texto ("15.90", ou "0.00" para frete a combinar), resposta com `id` e `checkout_url`, e `POST /draft_orders/{id}/confirm` converte em pedido, sem pré-condição nem corpo na documentação (o código só chama depois de pago). A página não diz se pagar o checkout já cria o pedido, nem se o link expira. Detalhe: a tabela diz que `shipping` é "array", mas as subpropriedades são de objeto, e mandamos um objeto (conferir com a loja real). `POST /pedidos/:id/confirmar` gera um link só por pedido; `POST /pagamentos/:id/simular-pago` só existe com o falso; 128 unitários + 9 e2e.
- **Etapa 6** (passagem para pessoa): deu certo; o código grava os fatos (motivo, agente, canal, intenção e o pedido aberto com itens e total, sem nome nem e-mail), e o modelo rápido escreve um resumo de 2 linhas depois de responder à cliente, sem atrasar a resposta. A entrada e a saída do resumo saem mascaradas. Se a IA falhar, o painel mostra só os fatos. Novos motivos: `falha_pagamento` e `falha_confirmacao`; 132 unitários + 9 e2e.
- **Etapa 7** (painel): deu certo; `GET /painel` em HTML simples (sem script, tudo escapado, sem dados pessoais) e `GET /painel/dados` em JSON, com funil por conversa, receita e ticket médio dos pedidos pagos (vêm da tabela de pedidos, que fica depois da limpeza), plano B, intenções, motivos e tempo de resposta (média e p90). A fila da equipe mostra o resumo e os fatos, e `POST /painel/conversas/:id/resolver` devolve a conversa ao bot. Novo `PAINEL_TOKEN` (vazio = aberto, só local); 136 unitários + 10 e2e.
