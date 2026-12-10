/**
 * ============================================================================
 * Tabela de Referência — Estoque Mínimo e Classe ABC (seção 12 do prompt)
 * ----------------------------------------------------------------------------
 * Fonte: planilha ConsultaIAbcMinimoCobertura.xlsx
 *        (consulta ConsultaIAbc_20261023_104023), extraída em 23/10/2026.
 * 127 produtos: classe A = 27, classe B = 15, classe C = 85.
 *
 * - "minimo" = estoque mínimo CONFIRMADO pela empresa, em unidades do produto.
 * - Cruzamento SEMPRE pelo CÓDIGO, nunca só pelo nome.
 * - Para atualizar: importe a planilha nova na tela "Respostas Tarefas"
 *   (a versão mais recente enviada prevalece) ou edite a lista abaixo.
 * ============================================================================
 */

export type RefItem = {
  codigo: string;
  nome: string;
  classe: "A" | "B" | "C";
  minimo: number | null; // null = produto cadastrado ainda sem mínimo
  unidade?: string | undefined;
  grupo?: string | undefined;
  origem?: string | undefined; // de onde veio o valor atual (tabela padrão, planilha…)
  atualizadoEm?: string | undefined;
};

export const REFERENCIA_FONTE =
  "Tabela de Referência de Estoque Mínimo e Classe ABC (ConsultaIAbcMinimoCobertura.xlsx, extraída em 23/10/2026)";

// [código, produto, classe ABC, estoque mínimo]
const DADOS: [string, string, "A" | "B" | "C", number][] = [
  ["87", "ACAFRAO PRIMAVERA 10G", "A", 26421],
  ["31", "ALECRIM PRIMAVERA 05G", "A", 5819],
  ["148", "ALHO FRITO PRIMAVERA 20G", "A", 7666],
  ["98", "ALHO GRANULADO PRIMAVERA 30G", "A", 6440],
  ["32", "BICARBONATO DE SODIO PRIMAVERA 27G", "A", 12667],
  ["21", "BOLDO DO CHILE PRIMAVERA 10G", "A", 8668],
  ["24", "CAMOMILA PRIMAVERA 08G", "A", 6618],
  ["47", "CEBOLA, ALHO E SALSA PRIMAVERA 30G", "A", 13686],
  ["44", "CHIMICHURRI PRIMAVERA 15G", "A", 30792],
  ["9", "CRAVO DA INDIA PRIMAVERA 10G", "A", 8873],
  ["106", "CURRY PRIMAVERA 10G", "A", 9392],
  ["11", "ERVA DOCE EM GRAO PRIMAVERA 10G", "A", 9153],
  ["42", "ESSENCIA DE BAUNILHA PRIMAVERA 30ML", "A", 6299],
  ["145", "LEMON PEPPER PRIMAVERA 30G", "A", 24349],
  ["16", "LOURO EM FOLHA PRIMAVERA 03G", "A", 13952],
  ["14", "OREGANO PRIMAVERA 05G", "A", 32851],
  ["144", "PAPRICA DEFUMADA PRIMAVERA 10G", "A", 52099],
  ["105", "PAPRICA DOCE PRIMAVERA 10G", "A", 18821],
  ["102", "PAPRICA PICANTE PRIMAVERA 10G", "A", 13568],
  ["3", "PIMENTA CALABRESA PRIMAVERA 15G", "A", 7662],
  ["1", "PIMENTA DO REINO EM GRAO PRIMAVERA 20G", "A", 5455],
  ["2", "PIMENTA DO REINO EM PO PRIMAVERA 20G", "A", 18780],
  ["23", "TEMPERO BAIANO PRIMAVERA 20G", "A", 6967],
  ["152", "TEMPERO DA ANA PRIMAVERA 20G", "A", 36921],
  ["151", "TEMPERO DO EDU PRIMAVERA 20G", "A", 29211],
  ["135", "TEMPERO PEGA MARIDO PRIMAVERA 20G", "A", 15829],
  ["150", "TEMPERO TARTARO PRIMAVERA 20G", "A", 8819],
  ["57", "ACAFRAO CUISINIER 50G", "B", 1870],
  ["90", "BICARBONATO DE SODIO CUISINIER 100G", "B", 3195],
  ["5", "CANELA EM CASCA PRIMAVERA 10G", "B", 5512],
  ["6", "CANELA EM PO PRIMAVERA 10G", "B", 4753],
  ["7", "CANELA EM PO PRIMAVERA 20G", "B", 3501],
  ["8", "CANELA EM PO PRIMAVERA 35G", "B", 4988],
  ["97", "CEBOLA GRANULADA PRIMAVERA 30G", "B", 3616],
  ["29", "COENTRO EM PO PRIMAVERA 10G", "B", 3217],
  ["13", "COMINHO EM PO PRIMAVERA 10G", "B", 5587],
  ["104", "ERVAS FINAS PRIMAVERA 10G", "B", 3895],
  ["28", "EUCALIPTO PRIMAVERA 05G", "B", 7],
  ["33", "GRANULADO CHOCOLATE PRIMAVERA 50G", "B", 3167],
  ["83", "SALSINHA PRIMAVERA 10G", "B", 3429],
  ["142", "TEMPERO MINEIRO PRIMAVERA 20G", "B", 4983],
  ["143", "VINAGRETE PRIMAVERA 30G", "B", 4834],
  ["48", "ACAFRAO CUISINIER 100G", "C", 862],
  ["445", "ACAFRAO PRIMAVERA 50G", "C", 325],
  ["313", "ACUCAR DE COCO PRIMAVERA 250G", "C", 81],
  ["446", "ALECRIM PRIMAVERA 50G", "C", 4],
  ["421", "ALFAZEMA PRIMAVERA 05G", "C", 103],
  ["414", "ALHO EM PO PRIMAVERA 60G", "C", 67.5],
  ["4066", "ALHO TRITURADO COM AÇAFRAO PRIMAVERA 200G", "C", 1470],
  ["4061", "ALHO TRITURADO PRIMAVERA SEM SAL 200G", "C", 3155],
  ["410", "AMACIANTE DE CARNE PRIMAVERA 100G", "C", 381],
  ["434", "AMARANTO EM FLOCOS PRIMAVERA 120G", "C", 4],
  ["43", "AZEITE DE DENDE PRIMAVERA 150ML", "C", 822],
  ["447", "BICARBONATO DE SODIO PRIMAVERA 50G", "C", 14],
  ["64", "BOLDO DO CHILE FULL LIFE 30G", "C", 1211],
  ["65", "CAMOMILA FULL LIFE 30G", "C", 407],
  ["436", "CANELA EM PO E.BBOM 35G", "C", 292],
  ["422", "CAPIM SANTO PRIMAVERA 10G", "C", 806],
  ["424", "CAVALINHA PRIMAVERA 10G", "C", 907],
  ["95", "CEBOLA, ALHO E SALSA CUISINIER 30G", "C", 996],
  ["430", "CEREAL MICRO BRANCO PRIMAVERA 50G", "C", 280],
  ["431", "CEREAL MICRO ESCURO PRIMAVERA 50G", "C", 320],
  ["432", "CEREAL MICRO MESCLADO PRIMAVERA 50G", "C", 375],
  ["423", "CHA MATE TOSTATO PRIMAVERA 10G", "C", 13],
  ["441", "CHIMICHURRI PRIMAVERA 50G", "C", 57],
  ["115", "COLORAL PRIMAVERA 50G", "C", 5],
  ["444", "COMINHO EM PO PRIMAVERA 50G", "C", 22],
  ["37", "CONFEITO MISSANGA PRIMAVERA 50G", "C", 1185],
  ["63", "ERVA DOCE EM GRAO FULL LIFE 50G", "C", 561],
  ["448", "ERVA DOCE EM GRAO PRIMAVERA 50G", "C", 16],
  ["425", "ESPINHEIRA SANTA PRIMAVERA 10G", "C", 870],
  ["154", "ESSENCIA DE MORANGO PRIMAVERA 30ML", "C", 25],
  ["52", "FARINHA DE LINHACA DOURADA PRIMAVERA 200G", "C", 550],
  ["50", "FARINHA DE LINHACA MARROM PRIMAVERA 200G", "C", 479],
  ["107", "FAROFA DE SOJA PRIMAVERA 200G", "C", 343],
  ["100", "GENGIBRE DESID PO PRIMAVERA 15G", "C", 926],
  ["36", "GRANULADO COLORIDO PRIMAVERA 50G", "C", 1346],
  ["433", "GRANULADO MESCLADO PRIMAVERA 50G", "C", 307],
  ["20", "HIBISCO PRIMAVERA 10G", "C", 2677],
  ["427", "HORTELA DESID PRIMAVERA 10G", "C", 237],
  ["440", "LEMON PEPPER PRIMAVERA 50G", "C", 66],
  ["58", "LOURO EM FOLHA CUISINIER 30G", "C", 2494],
  ["94", "MANJERICAO PRIMAVERA 10G", "C", 2249],
  ["26", "MARCELA PRIMAVERA 10G", "C", 628],
  ["1102", "MOLHO DE ALHO PRIMAVERA 150ML", "C", 349],
  ["1101", "MOLHO DE ALHO PRIMAVERA 500ML", "C", 302],
  ["1100", "MOLHO DE PIMENTA PRIMAVERA 150 ML", "C", 1344],
  ["1099", "MOLHO INGLÊS PRIMAVERA 150ML", "C", 504],
  ["19", "NOZ MOSCADA PRIMAVERA 08G", "C", 2134],
  ["153", "ORANGE PEPPER PRIMAVERA 20G", "C", 273],
  ["113", "OREGANO 100G - CUISINIER", "C", 1741],
  ["137", "OREGANO CUISINIER 250G", "C", 459],
  ["449", "PAPRICA DEFUMADA PRIMAVERA 50G", "C", 93],
  ["96", "PAPRICA DOCE CUISINIER 50G", "C", 725],
  ["450", "PAPRICA PICANTE PRIMAVERA 50G", "C", 14],
  ["4063", "PASTA DE ALHO C/CEBOLA E SALSA PRIMAVERA 200G", "C", 1940],
  ["4062", "PASTA DE ALHO COM AÇAFRAO PRIMAVERA 200G", "C", 774],
  ["4060", "PASTA DE ALHO PRIMAVERA SEM SAL 200G", "C", 2864],
  ["420", "PASTA DE ALHO SEM SAL PRIMAVERA 400G", "C", 725],
  ["419", "PASTA DE ALHO SEM SAL PRIMAVERA 900G", "C", 31],
  ["428", "PATA DE VACA PRIMAVERA 10G", "C", 156],
  ["56", "PIMENTA CALABRESA CUISINIER 30G", "C", 385],
  ["452", "PIMENTA CALABRESA PRIMAVERA 50G", "C", 10],
  ["60", "PIMENTA DO REINO EM PO CUISINIER 50G", "C", 1215],
  ["4", "PIMENTA DO REINO EM PO PRIMAVERA 35G", "C", 1629],
  ["443", "PIMENTA DO REINO EM PO PRIMAVERA 50G", "C", 307],
  ["426", "PSYLLIUM PRIMAVERA 150G", "C", 182],
  ["435", "QUINOA EM FLOCOS PRIMAVERA 120G", "C", 21],
  ["429", "SABUGUEIRO PRIMAVERA 3G", "C", 232],
  ["416", "SAL DE PARRILLA COM CHIMICHURRI PRIMAVERA 250G", "C", 166],
  ["417", "SAL DE PARRILLA COM ERVAS FINAS PRIMAVERA 250G", "C", 118],
  ["418", "SAL DE PARRILLA COM PAPRICA DEFUMAD PRIMAVERA 250G", "C", 123],
  ["415", "SAL DE PARRILLA PRIMAVERA 250G", "C", 141],
  ["101", "SAL ROSA DO HIMALAIA PRIMAVERA 1KG", "C", 235],
  ["67", "SAL ROSA DO HIMALAIA PRIMAVERA 330G", "C", 507],
  ["55", "SEMENTE DE CHIA PRIMAVERA 200G", "C", 809],
  ["51", "SEMENTE DE LINHACA DOURADA PRIMAVERA 200G", "C", 580],
  ["49", "SEMENTE DE LINHACA MARROM PRIMAVERA 200G", "C", 370],
  ["439", "TEMPERO DA ANA PRIMAVERA 50G", "C", 70],
  ["437", "TEMPERO DO CHEF PRIMAVERA 20G", "C", 1132],
  ["442", "TEMPERO DO EDU PRIMAVERA 50G", "C", 57],
  ["1096", "TEMPERO ESPECIAL C/ PIMENTA PRIMAVERA 500ML", "C", 1071],
  ["1097", "TEMPERO ESPECIAL S/ PIMENTA PRIMAVERA 500ML", "C", 1310],
  ["412", "TEMPERO PARA CHURRASCO PRIMAVERA 100G", "C", 236],
  ["411", "TEMPERO PARA FEIJAO PRIMAVERA 80G", "C", 198],
  ["413", "TEMPERO PARA FRANGO PRIMAVERA 100G", "C", 317],
  ["451", "TEMPERO PEGA MARIDO PRIMAVERA 50G", "C", 39],
];

export const REFERENCIA_PADRAO: RefItem[] = DADOS.map(([codigo, nome, classe, minimo]) => ({
  codigo,
  nome,
  classe,
  minimo,
}));

/** Pontos de atenção da tabela (informar quando afetarem a análise). */
export const PONTOS_ATENCAO: Record<string, string> = {
  "143":
    "Código 143 (VINAGRETE PRIMAVERA 30G): aparece em duas linhas na planilha original; mantida a linha com nome (classe B, mínimo 4834). Confirmar o mínimo correto no cadastro do Cronos.",
  "101":
    "Código 101 (SAL ROSA DO HIMALAIA PRIMAVERA 1KG): conferir a unidade no Inventário. Se for KG, o produto é excluído da análise.",
  "414":
    "Código 414 (ALHO EM PO PRIMAVERA 60G): mínimo fracionado (67,5), incomum para produto vendido em unidades. Validar no cadastro.",
  "28": "Código 28 (EUCALIPTO PRIMAVERA 05G): classe B com mínimo 7, muito abaixo dos demais de classe B. Validar no cadastro antes de usar como alerta.",
};

export const AVISO_CABECALHO =
  'O cabeçalho original da planilha chama a coluna de "CoberturaMinimaDiasMin", mas os valores foram tratados como estoque mínimo em unidades, conforme confirmação do responsável.';
