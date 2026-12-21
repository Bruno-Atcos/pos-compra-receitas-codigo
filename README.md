# Pós-compra inteligente — código (exemplo sanitizado)

Núcleo em JavaScript da automação de pós-compra descrita no
[estudo de caso](https://github.com/Bruno-Atcos/pos-compra-receitas-estudo-de-caso):
quando o pagamento é confirmado, o cliente recebe por e-mail um link com
vídeo de receitas para os itens que comprou.

> **Transparência:** este repositório é uma recriação didática e sanitizada
> da lógica da automação, com dados fictícios. Não contém código de
> produção, credenciais nem dados de clientes.

## Como funciona

```
Gateway de pagamento
        │  webhook "pagamento.confirmado"
        ▼
validarEventoPagamento ──► evento inválido/ignorado (com motivo)
        ▼
idempotência (pedidoId já processado?) ──► duplicado, não envia de novo
        ▼
selecionarReceitas(itens) ──► receitas por categoria, sem repetir vídeo
        ▼
montarEmailPosCompra ──► payload pronto para o envio transacional
```

Em produção, esse núcleo roda dentro de um fluxo de automação (n8n),
com a loja de idempotência numa tabela PostgreSQL com chave única e o
envio por um serviço de e-mail transacional. Aqui, essas dependências são
injetadas (`eventosProcessados`, `enviarEmail`), o que mantém a regra de
negócio testável sem infraestrutura.

## Decisões técnicas

- **Idempotência primeiro.** Gateways reenviam webhooks (retry, timeout,
  confirmação duplicada). Sem a trava por `pedidoId`, o cliente receberia
  o mesmo e-mail várias vezes — o erro mais comum em automação de
  pós-compra.
- **Marcar antes de enviar.** O pedido entra na loja de processados antes
  do envio, fechando a janela em que um reenvio simultâneo passaria.
- **Validação com motivo.** Evento malformado retorna `ignorado` com a
  razão, em vez de lançar exceção no meio do fluxo — facilita log e
  troubleshooting no orquestrador.
- **Regra desacoplada do transporte.** `montarEmailPosCompra` devolve um
  objeto `{ para, assunto, texto }`; trocar SMTP por API transacional não
  toca na regra.

## Rodar os testes

Sem dependências — só Node.js 18+:

```bash
npm test
```

Os testes cobrem validação, seleção de receitas sem duplicação, envio
único sob webhook reenviado e pedido sem receita cadastrada.
O payload de exemplo está em `examples/evento-pagamento.json`.

## Stack

JavaScript (ES modules) · Node.js · testes com `node:test` ·
arquitetura pensada para orquestração em n8n + PostgreSQL

---

Bruno Salgado · ATCOS AI — automação e IA para processos comerciais e operacionais
