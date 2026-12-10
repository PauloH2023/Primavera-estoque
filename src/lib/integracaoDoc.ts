/**
 * ============================================================================
 * PRIMAVERA Estoque — integracaoDoc.ts
 * ----------------------------------------------------------------------------
 * Gera o "Documento de integração" para entregar ao suporte / TI do Cronos:
 *   1. O que o app LÊ do Cronos hoje (rotas, campos, forma de acesso).
 *   2. A API que o app vai OFERECER (contrato), com token de 4 horas.
 *   3. Perguntas para o suporte responder.
 * Tudo sai da configuração atual (Configurações → Integração).
 * ============================================================================
 */
import type { ChronosApiConfig } from "./store";

export function documentoIntegracao(c: ChronosApiConfig, hoje = new Date()): string {
  const a = c.auth;
  const campo = (rot: string, v: string) => `| ${rot} | \`${v || "(não usado)"}\` |`;
  return `# Primavera Estoque — Documento de integração com o Cronos

Gerado em ${hoje.toLocaleString("pt-BR")}. Versão do contrato: **v1**.

O Cronos continua sendo o ERP oficial. O Primavera Estoque é a "torre de controle"
do estoque: lê saldos e cadastros, organiza conferências, inventários, ajustes,
avarias e devoluções.

---

## 1. O que o Primavera Estoque LÊ do Cronos (já pronto no app)

### 1.1 Forma de acesso

${
  a.modo === "fixo"
    ? `**Chave fixa:** o app envia em toda consulta o cabeçalho \`${a.cabecalho || "Authorization"}: ${a.prefixo}<chave>\`.`
    : `**Login com token que expira** (padrão OAuth2 / JWT):

1. O app faz \`POST ${a.urlLogin}\` (${a.formato === "form" ? "application/x-www-form-urlencoded" : "application/json"}) com:
   \`{ "${a.campoUsuario}": "<usuário>", "${a.campoSenha}": "<senha>"${a.extras ? `, ...${a.extras}` : ""} }\`
2. Espera receber o token em \`${a.caminhoToken}\` e a validade em \`${a.caminhoValidade || "(não informada)"}\`
   (em segundos, como \`expires_in\`, ou uma data). Sem validade na resposta, considera **${a.validadeHoras} horas**.
3. Envia em toda consulta: \`${a.cabecalho || "Authorization"}: ${a.prefixo}<token>\`.
4. Renova sozinho 5 minutos antes de vencer, ou ao receber **401**.`
}

### 1.2 Rotas consultadas (somente GET — o app não altera nada no Cronos)

| Uso | Rota |
|---|---|
| Endereço base | \`${c.baseUrl || "(a definir)"}\` |
| Estoque (saldos) | \`GET ${c.rotaEstoque || "(a definir)"}\` |
| Cadastro de produtos (opcional) | \`GET ${c.rotaProdutos || "(não usado)"}\` |

### 1.3 Campos esperados na resposta (nomes configuráveis no app)

| Campo no app | Campo no JSON do Cronos |
|---|---|
${[
  campo("Caminho da lista", c.campos.lista || "(raiz)"),
  campo("Código do produto *", c.campos.codigo),
  campo("Descrição *", c.campos.nome),
  campo("Saldo *", c.campos.saldo),
  campo("Estoque mínimo", c.campos.minimo),
  campo("Unidade", c.campos.unidade),
  campo("Consumo médio diário", c.campos.consumo),
  campo("Grupo / categoria", c.campos.categoria),
  campo("Preço de venda", c.campos.preco),
].join("\n")}

Exemplo de resposta aceita:

\`\`\`json
[
  { "codigo": "1", "descricao": "PIMENTA DO REINO EM GRAO PRIMAVERA 20G",
    "saldo": 9946, "estoqueMinimo": 5455, "unidade": "UN", "grupo": "Especiarias" }
]
\`\`\`

### 1.4 Dados que ajudariam muito (se a API oferecer)

- **Códigos de barras por produto** (aba "Código de Barras"): código · Unid · GTIN?
- **Tabela de conversão** (UM Final · fator · "1 FD-E contém 450 UN").
- **Movimentação por produto** e **Curva ABC** (hoje lidos por PDF/Excel).
- Indicação de produto **inativo**.

---

## 2. API que o Primavera Estoque vai OFERECER (contrato v1)

> Disponível quando o app passar a ter servidor (Fase B do plano). O contrato abaixo
> já está definido para o suporte avaliar e pedir campos a mais.

**Base:** \`https://<endereço-do-app>/api/v1\` · **Formato:** JSON (UTF-8) ·
**Datas:** ISO 8601 (\`2026-12-08T14:30:00-03:00\`)

### 2.1 Autenticação — token de 4 horas

\`\`\`http
POST /api/v1/auth/token
Content-Type: application/json

{ "client_id": "cronos", "client_secret": "<segredo>" }
\`\`\`

Resposta:

\`\`\`json
{ "access_token": "<jwt>", "token_type": "Bearer", "expires_in": 14400 }
\`\`\`

- O token vale **4 horas (14400 s)**. Depois disso a API responde **401** e é preciso pedir outro.
- Enviar em toda chamada: \`Authorization: Bearer <access_token>\`.
- Cada sistema integrado recebe seu próprio \`client_id\`/\`client_secret\`, que pode ser revogado.
- Toda chamada fica registrada na auditoria (quem, quando, o quê).

### 2.2 Rotas de consulta

| Rota | Devolve |
|---|---|
| \`GET /produtos\` | código, descrição, unidade, grupo, mínimo, máximo, endereço, ativo |
| \`GET /produtos/{codigo}/codigos-barras\` | código de barras, unid, quantas UN contém |
| \`GET /saldos?situacao=disponivel\\|bloqueado\\|em_analise\` | código, endereço, situação, quantidade |
| \`GET /ajustes?status=aprovado\` | ajustes aprovados para lançar no Cronos (código, diferença, motivo) |
| \`GET /ocorrencias?tipo=avaria\\|devolucao&desde=...\` | nº, NF, cliente, motorista, rota, itens, motivo, situação, boleto |
| \`GET /registros?mes=2026-12\` | Registro do Mês (atividades) |

### 2.3 Rotas de envio (o Cronos avisando o app)

| Rota | Recebe |
|---|---|
| \`POST /notas-devolucao\` | NF de devolução: número, cliente, itens (código, qtd), motivo |
| \`POST /ajustes/{id}/lancado\` | confirma que o ajuste foi lançado no Cronos (nº do lançamento) |
| \`POST /ocorrencias/{id}/boleto\` | situação do boleto: com, sem, pendente, em análise, regularizado |

Regras: nada é apagado; envio repetido com o mesmo identificador é ignorado (sem duplicidade);
erros voltam com \`{ "erro": "mensagem", "campo": "nome" }\`.

---

## 3. Perguntas para o suporte do Cronos

1. A API do Cronos existe na nossa licença? Qual o endereço (base URL)?
2. Como é o acesso: chave fixa ou login (usuário/senha, client_id/secret)? Qual a rota do login?
3. Quanto tempo vale o token? Ele vem com \`expires_in\`?
4. Quais rotas existem para: estoque/saldos, produtos, códigos de barras, conversão de unidades, movimentação?
5. Nomes exatos dos campos (ou um exemplo de resposta JSON de cada rota).
6. O servidor libera acesso pelo navegador (CORS) para o endereço do app?
7. O Cronos consegue **enviar** dados para uma API externa (webhook)? Quais eventos?
`;
}

export function baixarDocumentoIntegracao(c: ChronosApiConfig) {
  const blob = new Blob([documentoIntegracao(c)], { type: "text/markdown;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `integracao-primavera-estoque-${new Date().toISOString().slice(0, 10)}.md`;
  link.click();
  URL.revokeObjectURL(link.href);
}
