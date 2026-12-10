# Primavera Estoque

Central de controle e monitoramento de estoque da **Produtos Primavera**, para a rotina do Auxiliar de Logística.
Faz parte do mesmo padrão do **Primavera Entregas** (visual, tecnologia e forma de trabalhar).

- O **Chronos continua sendo o ERP oficial**. Este app é a "torre de controle": audita saldos, antecipa rupturas e organiza as prioridades do dia.
- Os dados ficam **só neste computador** (armazenamento do navegador), funcionando offline. Faça backup em Configurações.

## Telas

| Seção      | Tela                                                                                                                                                                                                             | O que faz                                                                                                                                                                                 |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Operação   | Dashboard                                                                                                                                                                                                        | Indicadores, pendências do dia, prioridades                                                                                                                                               |
|            | **Respostas Tarefas** (também: Excel com aba por pergunta, folha de contagem para imprimir, leitor de código de barras, grupos de material fora da análise, comparação com o dia anterior e gráfico de evolução) | Cruza Inventário + Curva ABC + Movimentação + Tabela de Referência, contagem física com divergência na hora, 15 respostas do prompt oficial, PDF por pergunta, relatório final e WhatsApp |
|            | Minhas Prioridades                                                                                                                                                                                               | O que fazer hoje, incluindo ajustes e pallets                                                                                                                                             |
|            | Conferência                                                                                                                                                                                                      | Bipar/contar na bancada e comparar com o sistema                                                                                                                                          |
|            | Ajustes                                                                                                                                                                                                          | Motivo + aprovação antes de corrigir no Chronos                                                                                                                                           |
|            | Produção → Estoque                                                                                                                                                                                               | Pallets: aguardando → recebido → conferido → lançado                                                                                                                                      |
|            | Inventário                                                                                                                                                                                                       | Cíclico ou geral: 1ª contagem → 2ª contagem → conciliação                                                                                                                                 |
| Análises   | Estoque, Negativos, Zerados, Mínimo, Cobertura                                                                                                                                                                   | Listas analíticas com score de risco                                                                                                                                                      |
| Documentos | Relatório diário                                                                                                                                                                                                 | WhatsApp, Excel e PDF                                                                                                                                                                     |
|            | Importar Chronos                                                                                                                                                                                                 | PDFs (Inventário, Curva ABC, Movimentação), Excel/CSV ou API                                                                                                                              |
|            | Estoque mínimo e produtos                                                                                                                                                                                        | Importa a planilha de mínimos atualizados e a de produtos novos (com prévia), edição direta e histórico                                                                                   |
| Sistema    | Configurações                                                                                                                                                                                                    | Regras, integração com API do Chronos, backup                                                                                                                                             |

> **Bloqueio local:** na primeira vez, o app pede para criar um PIN de 4 números. Depois, só abre com o PIN. O bloqueio fica só neste computador e não protege os dados de quem tem acesso ao navegador — é uma trava de tela, não um login por usuário.

## Onde fica cada coisa no código

| Arquivo                         | Conteúdo                                                                 |
| ------------------------------- | ------------------------------------------------------------------------ |
| `src/lib/store.ts`              | Dados salvos, tipos e motor de regras (score, cobertura)                 |
| `src/lib/operacao.ts`           | Ações de conferência, ajustes, pallets e inventário                      |
| `src/lib/analise/leitura.ts`    | Leitura de PDF/TXT do Cronos, Excel/CSV e XML de NF-e/MDF-e              |
| `src/lib/analise/motor.ts`      | Regras do prompt oficial e as 15 seções do relatório                     |
| `src/lib/analise/referencia.ts` | Tabela de Referência de estoque mínimo e classe ABC (23/10/2026)         |
| `src/lib/analise/pdf.ts`        | PDF por pergunta, PDFs 1 a 1 (.zip), relatório final e folha de contagem |
| `src/lib/analise/cadastro.ts`   | Importação das planilhas de estoque mínimo e de produtos novos           |
| `src/lib/elegivel.ts`           | Regra única do que fica fora: unidade KG e grupos de material            |
| `src/lib/chronosApi.ts`         | Conexão opcional com a API do Chronos (só leitura)                       |
| `src/lib/chronosPdf.ts`         | Leitura e confronto dos PDFs do Chronos                                  |
| `src/lib/importer.ts`           | Leitura e validação de Excel/CSV                                         |
| `src/components/AppShell.tsx`   | Menu lateral, cabeçalho e busca Ctrl+K                                   |
| `src/routes/*.tsx`              | Uma tela por arquivo                                                     |
| `src/styles.css`                | Cores e fontes do padrão Primavera                                       |

## Instalar na área de trabalho (funciona sem internet)

No Chrome ou Edge, abra o app e clique em **🖥️ Instalar na área de trabalho** (no fim do menu lateral).
O ícone aparece na área de trabalho e o app abre em janela própria, mesmo sem internet.
Os dados continuam só neste computador: faça o backup em Configurações.

## Rodar no PC

```
npm install
npm run dev
```

Testes: `npm test` · Versão final: `npm run build`

Para publicar no GitHub, veja **[GUIA-GITHUB.md](GUIA-GITHUB.md)**.
