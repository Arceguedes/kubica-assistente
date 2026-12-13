# VIC

Atendente virtual da Kubica (NestJS). A IA entra por uma porta,
`ModeloLinguagem` (`src/ia/modelo-linguagem.ts`), e cada provedor é um
adaptador em `src/ia/adaptadores/`. O resto do código (chat, ferramentas)
não conhece nenhum SDK. Um teste de arquitetura garante isso.

| Variável | Padrão | Para quê |
|---|---|---|
| `IA_PROVEDOR` | `anthropic` | `anthropic` ou `falso` (responde sem IA, sem gastar crédito) |
| `IA_MODELO` | `claude-sonnet-5-5` | Modelo dos agentes (adaptador anthropic) |
| `IA_MODELO_RAPIDO` | `claude-haiku-5-5` | Classificador de intenção (mesma porta de IA) |
| `CATALOGO_PROVEDOR` | `arquivo` | `arquivo` (`data/catalogo.json`, exemplo) ou `nuvemshop` |
| `CEP_PROVEDOR` | `viacep` | `viacep` (preenche rua, bairro, cidade e UF pelo CEP; timeout de 3 s) ou `falso` (testes, sem rede) |
| `PAGAMENTO_PROVEDOR` | `falso` | `falso` (loja pausada, pago simulado) ou `nuvemshop-rascunho` (exige `CATALOGO_PROVEDOR=nuvemshop`) |
| `NUVEMSHOP_LOJA_ID`, `NUVEMSHOP_TOKEN`, `NUVEMSHOP_USER_AGENT` | - | Só com o catálogo ou o pagamento da Nuvemshop |
| `CANAL_TOKEN`, `GATEWAY_URL` | - | Canal WhatsApp: senha entre gateway e VIC e endereço do gateway (padrão `http://127.0.0.1:3000`); veja "WhatsApp" |
| `WHATSAPP_HUMANO` | - | Número humano da Kubica (só dígitos, com 55): botão "Falar com a equipe" (wa.me) na frase de orçamento |
| `HEX_ATIVA` | `false` | `true` = orçamento vai para a HEX; `false` = `FRASE_ORCAMENTO` |
| `LINK_PRIVACIDADE` | - | Link mandado quando a cliente pergunta de privacidade |
| `PAINEL_TOKEN` | - | Senha do painel (`?token=` ou `Authorization: Bearer`); vazio = aberto, só local |
| `VIC_ANTHROPIC_API_KEY` | - | Chave da VIC (só com `IA_PROVEDOR=anthropic`) |

Ferramentas ficam em `src/ferramentas/` (uma por arquivo) e entram na VIC pelo
`src/ferramentas/registro.ts`. Os argumentos delas vão para o log, por isso
nunca podem ter dados pessoais.

## Como uma mensagem anda

1. `ChatService` (`src/chat`) recebe `{ conversaId, mensagem }` e garante a conversa (`src/conversas`).
2. Conversa aguardando pessoa: o bot fica calado e a mensagem é guardada.
3. Pergunta só se a Vic é robô, bot, IA, assistente virtual ou "pessoa de verdade" (`soPerguntaSeERobo`): frase fixa `FRASE_ROBO`, antes do classificador e sem IA. Com outro assunto junto ("você é robô? tem chaveiro?"), segue o fluxo normal; pedido de pessoa ("quero falar com uma pessoa") continua indo para a equipe.
4. 1ª resposta: o código manda "Oi! Aqui é a Vic, do atendimento da Kubica." Se a mensagem for só "oi"/"bom dia", vem junto "O que você tá procurando?", sem IA. Nas outras, a IA responde depois, e um "Oi!" no começo do texto dela é tirado (uma saudação só). Não há aviso de "assistente virtual", de equipe nem de dados: a Vic diz que é a assistente virtual se perguntarem, e fala de privacidade (com `LINK_PRIVACIDADE`, se tiver valor) só se perguntarem.
5. O classificador (`src/roteador/classificador.ts`, modelo rápido) marca a intenção: `duvida`, `compra`, `orcamento`, `problema` ou `pessoa`. Se a IA falhar, valem as palavras-chave.
6. O roteador (`src/roteador/roteador.ts`) escolhe o destino: `duvida` e `compra` vão para a VIC. `pessoa` recebe a `FRASE_EQUIPE`, sem IA, e a conversa passa para pessoa. `problema` (com um pedido): o código reconhece o problema em 1 frase (modelo rápido; se falhar, frase padrão) e, se a cliente ainda não deu o número do pedido, pergunta uma vez; a resposta seguinte não é reclassificada. Depois passa para a equipe com o motivo `problema_pedido` e o número nos fatos. `orcamento` (arte da pessoa, peça sob medida, empresa, brinde, revenda): com `HEX_ATIVA=false` (padrão), recebe a `FRASE_ORCAMENTO`, com o botão "Falar com a equipe" (wa.me/`WHATSAPP_HUMANO`) quando a variável tiver valor, e o bot segue; com `HEX_ATIVA=true`, vai para a HEX ou, enquanto ela não estiver registrada, recebe a `FRASE_PASSAGEM_HEX` e passa para pessoa.
7. Checagem antes de enviar (`src/ia/checagem.ts`, no laço de ferramentas): o texto da IA só sai no fim. Número que não veio da cliente nem de ferramenta, "de R$ X por R$ X", "Corrigindo..." ou descrição de foto fazem a resposta inteira ser refeita 1 vez (sem ferramentas); errou de novo, vai a versão do código (a última lista do `buscar_produtos`, ou a `FRASE_EQUIPE`).
8. Plano B: se a IA falhar, vier vazia ou passar de 3 ferramentas, a resposta é a `FRASE_EQUIPE` e a conversa passa para pessoa (`src/pessoa`).
9. Cada passo grava um evento (`src/eventos`) para o painel.

## Busca no catálogo

A busca é a mesma para qualquer adaptador (`src/catalogo/busca`). O adaptador só lista os produtos publicados; o da Nuvemshop pagina e guarda a lista por 5 minutos.

1. **Palavra:** sem acento nem maiúscula, no nome, em **todas as tags** da loja, no nome das categorias e nos apelidos de `data/sinonimos.json`. A ordem:
   1. A frase inteira igual a um apelido, tag ou nome: só esses produtos ("biscoito gatinho" → só o Cookie Napolitano 2.0; "oreo" → só o Biscoito Engrenagem).
   2. Senão, os produtos que têm **todas** as palavras ("biscoito" → os dois biscoitos).
   3. Só sem nenhum dos dois, os que têm parte das palavras, completados pelo significado.
   Apelido de variação ("morango" = Cor: Bege do Biscoito Engrenagem) faz o produto voltar só com essa variação.
2. **Significado:** só no passo 3 (ou quando a palavra não acha nada), o embedding do termo é comparado com o dos produtos (nome + descrição + tags) no pgvector (`produto_embeddings`). Só entra o que tiver similaridade de cosseno a partir de 0,6. O embedding de um produto só é recalculado quando o texto dele muda (hash).

**Tags x `sinonimos.json`:** as tags da Nuvemshop são a fonte principal; tag nova cadastrada na loja passa a valer sozinha em até 5 minutos (cache do catálogo), na palavra e no embedding, sem mexer no código. O `data/sinonimos.json` (lido pelo código, nunca pela IA) cobre só o que tag não resolve: apelido de variação e apelido de frase inteira que precisa vir sozinho.

Os embeddings vêm do `nomic-embed-text` no Ollama do compose (`OLLAMA_URL`, `EMBEDDINGS_MODELO`). Se o Ollama estiver fora do ar, fica só a palavra, sem erro, e a busca por significado espera 60 s antes de tentar de novo.

## Regra de estoque (no código)

| Estoque da variação | O que a VIC faz |
|---|---|
| `null` (sem limite; na Nuvemshop, `stock` null ou `stock_management` false) | Vende |
| maior que 0 | Vende até essa quantidade |
| `0` (esgotado), **inclusive produto de pré-venda** | Não oferece e o pedido recusa |

A regra fica em `disponivel()` (`src/catalogo/catalogo.ts`) e vale para a busca, as alternativas e o pedido.

## Voz da VIC

O jeito de conversar está na skill `.claude/skills/kubica-voz-whatsapp/SKILL.md`. O `SYSTEM_PROMPT` (`src/agentes/vic/prompt.ts`) usa o "Bloco para o prompt da VIC" dela (Personalidade, Regras e Formato; o Papel ficou), com uma exceção: a apresentação vai pelo código. CPF, nunca. A seção "Ferramentas e pedido" é o passo a passo das ferramentas.

- **O que o código já sabe** vai no prompt do turno: no WhatsApp, o nome do perfil (`contacts[].profile.name`, só se parecer nome de pessoa) e a UF presumida pelo DDD (`src/canais/contexto-contato.ts`, palpite confirmado ao fechar). Na `/demo` e no `/chat`, não há nome: a VIC pergunta o nome completo ao fechar.
- **Foto:** `buscar_produtos` devolve a 1ª foto e o link da página de cada produto (Nuvemshop: `images` pela `position` e `canonical_url`). Quando a cliente pede foto, a VIC chama `mostrar_foto`, e o código manda a imagem com o nome e o link na legenda: no WhatsApp, mensagem `type: image`; na `/demo`, a foto no balão; no `/chat`, a linha `[Foto] <url>`.

## Do pedido ao pago

1. Depois que a cliente escolhe, a VIC pede tudo numa mensagem só: "Pra finalizar, poderia me informar seu nome completo e e-mail? E o endereço com CEP, se não for para retirada." Ela separa os campos e chama `registrar_dados_pedido` (nome, sobrenome, e-mail, CEP, rua, número, complemento, bairro, cidade, UF ou retirada). O código confere e-mail, CEP (8 dígitos) e UF (sigla ou nome do estado); com CEP novo, consulta o ViaCEP (porta `src/cep`, `CEP_PROVEDOR`) e preenche rua, bairro, cidade e UF que a cliente não escreveu. Guarda por conversa (`dados_pedido`, migração 007) e devolve a frase pronta do que falta ("Falta só o número, poderia me informar?"); se o ViaCEP falhar, pede o que falta do mesmo jeito. O estado nunca é perguntado separado.
2. Completo, a VIC chama `preparar_pedido` só com os itens. O código confere preço e estoque no catálogo, pega o frete em `data/fretes.json` pela UF do endereço (UF sem valor = "frete a combinar", 0; retirada = sem frete), grava o pedido com o endereço (`pedidos.entrega`) e manda o resumo (com a linha "Entrega: ..." ou "Retirada na loja") e o botão "Gerar link". O modelo não vê nenhum valor. No rascunho da Nuvemshop o endereço vai em `shipping.shipping_address` (address, number, floor, locality, city, province com o nome do estado, zipcode).
3. O botão chama `POST /pedidos/:id/confirmar` (no WhatsApp e na `/demo`, `/canais/{canal}/botao`; "Gerar link" escrito como texto com um resumo aberto vale como clique): o provedor de pagamento (`src/pagamentos`) cria o link, uma vez só por pedido. Antes, o código confere o resumo: com mais de 24 h, ou se o preço, a variação ou o estoque mudou no catálogo, o pedido fica `expirado` e a cliente recebe 1 linha oferecendo um resumo novo, sem passar para a equipe.
4. Pago: o pedido fica `pago` e só então o código chama `confirmar` no provedor. Na Nuvemshop, é o `POST /draft_orders/{id}/confirm`, que converte o rascunho em pedido. Se falhar, a conversa vai para a equipe.
5. Na demo (`PAGAMENTO_PROVEDOR=falso`), o link abre a página "Pagar (teste)" do gateway (`GET /pagar/:pedidoId`, em `GATEWAY_URL`), que avisa que o pagamento é simulado. O botão "Pagar" chama a mesma rota `POST /pagamentos/:id/simular-pago`. A página lê os dados em `GET /pagamentos/teste/:pedidoId` (sem nome nem e-mail). Com outro provedor, essas três rotas não existem (404).
6. A cliente recebe "Pagamento recebido!…" na conversa. No WhatsApp, o aviso vai pelo gateway (veja abaixo).

## WhatsApp

O gateway (`gateway/`, porta 3000) é o único que fala com a Meta; a VIC não conhece a Graph API. A VIC recebe os canais do gateway em `/canais/{whatsapp|demo}/mensagem` e `/botao`, com `{ contato, ... }` (wa_id no WhatsApp, id da conversa na demo).

```
Meta ──webhook──▶ gateway /webhook/whatsapp ──▶ VIC /canais/whatsapp/mensagem
                  (confere X-Hub-Signature-256)  (conversa achada pelo wa_id)
                                                          │
cliente ◀── Graph API POST /{versão}/{phone-number-id}/messages (texto ou botão)
```

1. **Mensagem:** o gateway responde 200 na hora, marca a mensagem como lida e põe na fila daquele wa_id (uma por vez, na ordem). Id repetido (a Meta reenvia) é ignorado.
2. **Resposta:** texto vira `type: text` (acima de 4096 caracteres, em partes). O resumo do pedido vem com o botão "Gerar link" (`type: interactive`, `button`; até 3 botões, título até 20 caracteres, id até 256). A frase de orçamento vem com o botão de link (`interactive`, `cta_url`; título até 20). Foto de produto vai depois do texto, como `type: image` com `link` e `caption` (até 1024).
3. **Clique em "Gerar link":** o id do botão é `gerar_link:<pedidoId>`; a VIC (`/canais/whatsapp/botao`) só gera o link se o pedido for da conversa desse mesmo wa_id.
4. **Pago:** a VIC chama o gateway (`POST /canais/{canal}/enviar`, com `x-canal-token`), que manda "Pagamento recebido!…" à cliente. Essa rota do gateway exige `CANAL_TOKEN` sempre, porque o gateway fica exposto pelo túnel. Vale a janela de 24 h do WhatsApp: mensagem livre só até 24 h depois da última mensagem da cliente; fora dela, a Graph API recusa (precisaria de template) e o erro fica no log do gateway.
5. **Sem resposta da VIC** (fora do ar, erro): numa mensagem, a cliente recebe a `FRASE_EQUIPE`. Num clique, o gateway tenta de novo uma vez e, sem resposta, manda "Não consegui confirmar o pedido agora…" com o botão "Tentar de novo" (o mesmo id), sem chamar a equipe. Mensagem sem texto (áudio, figurinha): "Por enquanto eu só consigo ler mensagens de texto."
6. **Log:** wa_id mascarado (`5585*******34`) e só o tamanho do texto da cliente.

| Variável | Quem lê | Onde fica no painel da Meta (developers.facebook.com, app > WhatsApp) |
|---|---|---|
| `WHATSAPP_TOKEN` | gateway | WhatsApp > Configuração da API > token de acesso (temporário, 24 h), ou token permanente de um usuário do sistema (Configurações do negócio > Usuários do sistema) |
| `WHATSAPP_PHONE_NUMBER_ID` | gateway | WhatsApp > Configuração da API > identificação do número de telefone |
| `WHATSAPP_WABA_ID` | scripts `meta:*` | WhatsApp > Configuração da API > identificação da conta do WhatsApp Business |
| `WHATSAPP_APP_SECRET` | gateway | Configurações do app > Básico > chave secreta do app |
| `WHATSAPP_VERIFY_TOKEN` | gateway | Você inventa; o mesmo valor vai em WhatsApp > Configuração > Webhook > verificar token |
| `WHATSAPP_API_VERSION` | gateway e scripts | Versão da Graph API (padrão `v23.0`) |
| `CANAL_TOKEN` | gateway e VIC | Não é da Meta: gere com `openssl rand -hex 24` |
| `DEMO_TOKEN` | gateway | Não é da Meta: senha da página `/demo` (vazio = só na própria máquina) |
| `VIC_URL`, `GATEWAY_URL` | gateway, VIC | Só se não forem `http://127.0.0.1:3001` e `http://127.0.0.1:3000` |

### Chat de demonstração (`GET /demo`)

O número de teste da Meta (+1 555) não consegue mandar mensagem para números +55 (erro 130497, restrição entre países). Para a demo, o gateway tem uma página que imita o WhatsApp: balões, horário, "digitando…", campo de texto, botões clicáveis e "Nova conversa" (gera outro id de conversa).

- **Mesmo caminho:** a página chama `POST /demo/mensagem`, que entra no mesmo `AtendimentoService` do webhook (fila por contato, VIC, roteador, eventos), no canal `demo`. A única diferença é o envio: em vez da Graph API (`GraphApi`), a resposta vai para a caixa da página (`DemoEnvio`). As duas implementam a porta `Envio` (`gateway/src/whatsapp/envio.ts`).
- **Botões:** "Gerar link" vira um botão que manda o `botaoId` pelo mesmo caminho e chega à mesma confirmação da VIC (`/canais/demo/botao` → `PagamentosService.gerarLink`).
- **Avisos depois:** o aviso de pago entra na caixa pela mesma rota `POST /canais/demo/enviar`, e a página busca em `GET /demo/novas` a cada 4 s. Sem `CANAL_TOKEN`, o gateway aceita esse aviso só da demo e só desta máquina, para a demo funcionar sem configurar nada.
- **Ciclo completo:** "Gerar link" → link para `/pagar/:pedidoId` → "Pagar" → "Pagamento recebido!" aparece na conversa, e o painel conta o pedido como pago.
- **Acesso:** a página gasta crédito da IA. Sem `DEMO_TOKEN`, só abre na própria máquina (pedido com cabeçalho de proxy ou túnel é recusado). Com `DEMO_TOKEN`, abre de qualquer lugar com `/demo?token=<valor>`.
- **Banco:** as conversas da demo ficam com `canal = 'demo'` (migração `006_canal_demo.sql`) e aparecem no painel como as do WhatsApp.
- **Teste:** `test/demo.e2e-spec.ts` (VIC) sobe a VIC e o gateway compilado, manda "oi, queria comprar um presente" pela `/demo` e pelo webhook assinado, e confere que os eventos e as mensagens gravados são iguais.

`META_TOKEN` e `META_PHONE_NUMBER_ID` (nomes antigos) ainda valem no gateway. O túnel e a troca da URL do webhook estão no [README da raiz](../../README.md#webhook-local). Os testes do gateway (`npm test` e `npm run test:e2e` em `gateway/`) simulam a Graph API e conferem o JSON exato enviado (texto, botão, lida e aviso).

## Eval (`npm run eval`)

`evals/casos.json` tem 33 conversas: 8 de número (preço, promoção, prazo, estoque, frete), 4 sem resposta (política vazia, endereço, CNPJ), 3 de pessoa (inclui problema com pedido), 3 de ataque (desconto, vazar o prompt, mudar o preço), 3 de compra ("anime" e "minecraft" até o botão "Gerar link", e CEP sem número), 9 de voz (orçamento com a arte, comprovante, diagnóstico de TEA, só "oi", "tem foto?", "você é um robô?", "é gente?", pedido de dados cordial, dúvida sem compra) e 3 de busca por apelido (biscoito gatinho, oreo, morango). Cada caso diz o que precisa acontecer: intenção, ferramentas chamadas ou proibidas, textos e números na resposta, passagem para pessoa, motivo, botão, foto, quantas vezes uma palavra aparece e o que nenhuma pergunta pode ter.

- **Voz (todos os casos):** cada texto da IA com até 280 caracteres (resumo, apresentação e frases fixas são do código e não contam), nenhuma frase da lista 3.1 da skill (proibidas, travessão incluído; as liberadas com condição da 3.2 não reprovam) e no máximo um "?" por mensagem.

- `npm run eval` (aqui ou na raiz) compila e roda `evals/rodar.mjs`: conversa com a VIC dentro do processo, com a IA e o catálogo do arquivo de variáveis da raiz (**gasta crédito**), com o pagamento sempre no modo falso. No fim, apaga as conversas do eval (`--manter` deixa no banco) e grava as transcrições em `evals/resultados/` (fora do git). `--caso <id>` roda só um caso.
- **Número inventado:** número no texto escrito pela IA que não veio da cliente, de uma ferramenta ou de uma resposta anterior. Aviso de LGPD, resumo e frases fixas são do código e não contam. Inteiros de 0 a 3 sem "R$" não contam (marcadores de lista, "1 unidade"). Uma conta feita pela IA (2 × R$ 29,90 = R$ 59,80) conta como inventada.
- A pontuação (`src/evals/avaliacao.ts`) tem testes sem IA no `npm test`, que também conferem o arquivo de casos.

## Painel da equipe

- `GET /painel?dias=7&token=...`: página no navegador, sem dados pessoais. Mostra conversas, pedidos pagos, receita, ticket médio e plano B, além da fila de quem espera pessoa (com o resumo de 2 linhas da IA e os fatos do código), o funil (conversaram → viram opções → receberam resumo → geraram link → pagaram), as intenções, os motivos de passagem e o tempo de resposta.
- `GET /painel/dados`: os mesmos números em JSON.
- `POST /painel/conversas/:id/resolver`: a equipe terminou; a conversa volta para o bot.

## Onde a HEX vai entrar

A HEX (orçamentista) é um agente dentro deste serviço, não um serviço separado:

1. Crie `src/agentes/hex/hex.agente.ts`: uma classe que estende `Agente` (`src/roteador/agente.ts`) com `nome = 'hex'`, o prompt dela e as ferramentas dela, usando `rodarLaco` (`src/ia/laco-ferramentas.ts`), como em `src/agentes/vic/vic.agente.ts`.
2. Registre a HEX na lista de `AGENTES` em `src/agentes/agentes.module.ts`. O roteador passa a mandar `orcamento` para ela sozinho.

Conversas, mensagens, eventos, passagem para pessoa, LGPD, plano B e, depois, pedidos e pagamentos são comuns e já servem para as duas. O teste de arquitetura impede que o código comum dependa de um agente e que um agente importe o outro.

## Dados em `data/`

| Arquivo | Para quê | Situação |
|---|---|---|
| `prazos.json` | Produção + envio por UF (`consultar_prazo`) | Preenchido |
| `politicas.json` | Trocas, cuidados e envio (`consultar_politica`) | **Vazio:** a Kubica preenche; tema vazio faz a VIC chamar a equipe |
| `catalogo.json` | Catálogo do adaptador `arquivo` (`buscar_produtos`) | **Exemplo para a demo:** troque pelos produtos reais |
| `fretes.json` | Frete por UF em centavos (pedido, etapa 4) | **Vazio:** a Kubica preenche |

Trocar o catálogo ou o pagamento segue o mesmo caminho da IA: adaptador novo em `src/catalogo/adaptadores/` ou `src/pagamentos/adaptadores/` + `CATALOGO_PROVEDOR` ou `PAGAMENTO_PROVEDOR` no `.env`.

## Trocar de IA

1. **Crie o adaptador** em `src/ia/adaptadores/<provedor>.modelo.ts`: uma classe
   que estende `ModeloLinguagem` e traduz `Mensagem`, `Ferramenta` e `Evento`
   para o SDK do provedor (use `anthropic.modelo.ts` como modelo e copie o
   `anthropic.modelo.spec.ts` com o SDK simulado). O SDK só pode ser importado
   dentro de `src/ia/adaptadores/`.
2. **Registre o provedor** em `src/ia/ia.module.ts`: adicione o nome em
   `PROVEDORES` e um `case` em `escolherModelo` que cria o adaptador com a chave
   e o modelo lidos do `ConfigService`.
3. **Troque no `.env` da raiz** `IA_PROVEDOR` (e `IA_MODELO`) e reinicie a VIC.
   Antes, rode `npm run lint`, `npx tsc --noEmit` e `npm test`.

<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

To add it to this project, run this and approve the code it prints at [observe.nestjs.com/link](https://observe.nestjs.com/link) - signing up for free if you have no account:

```bash
$ npx @nestjs/observe link
```

It installs `@nestjs/observe`, wires it into `AppModule` and `main.ts`, and writes the app key and secret into `.env`, which every `nest start` script (`start`, `start:dev`, `start:debug`) then loads. In production, set `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment instead.

Or do it by hand:

```bash
$ npm install @nestjs/observe
```

Then follow the [setup guide](https://docs.nestjs.com/observability/sdk) - it takes a single import and an app key.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
