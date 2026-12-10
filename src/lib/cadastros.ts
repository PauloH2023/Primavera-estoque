/**
 * ============================================================================
 * PRIMAVERA Estoque — cadastros.ts (cadastros auxiliares)
 * ----------------------------------------------------------------------------
 * Listas usadas nos formulários (sempre em lista suspensa, nunca digitadas
 * de novo): endereços de armazenagem, clientes, motoristas, rotas, motivos
 * de devolução, tipos e origens de avaria.
 *
 * Regras: código único por lista · nada é apagado (fica INATIVO) · toda
 * mudança vai para o histórico do item · importação por planilha só
 * acrescenta ou atualiza o nome/detalhe.
 * ============================================================================
 */
import * as XLSX from "xlsx";
import { getState, setState, uid, type ItemAux, type ListaAux } from "./store";

const agora = () => new Date().toISOString();
const usuario = () => getState().rules.usuario || "Auxiliar de Logística";

/** Nome de cada lista e o que significam os campos. */
export const INFO_LISTA: Record<
  ListaAux,
  { titulo: string; icone: string; codigo: string; nome: string; detalhe: string }
> = {
  enderecos: {
    titulo: "Endereços de armazenagem",
    icone: "📍",
    codigo: "Endereço (ex.: A-02-1)",
    nome: "Descrição (ex.: Rua A · Prédio 02 · Nível 1)",
    detalhe: "Observação",
  },
  clientes: {
    titulo: "Clientes",
    icone: "🏪",
    codigo: "Código no Cronos",
    nome: "Nome / razão social",
    detalhe: "Cidade / observação",
  },
  motoristas: {
    titulo: "Motoristas",
    icone: "🚚",
    codigo: "Código / matrícula",
    nome: "Nome",
    detalhe: "Placa / telefone",
  },
  rotas: {
    titulo: "Rotas",
    icone: "🛣️",
    codigo: "Código da rota",
    nome: "Nome da rota",
    detalhe: "Cidades / observação",
  },
  motivosDevolucao: {
    titulo: "Motivos de devolução",
    icone: "↩️",
    codigo: "Código",
    nome: "Motivo",
    detalhe: "Observação",
  },
  tiposAvaria: {
    titulo: "Tipos de avaria",
    icone: "💥",
    codigo: "Código",
    nome: "Tipo",
    detalhe: "Observação",
  },
  origensAvaria: {
    titulo: "Origens de avaria",
    icone: "📌",
    codigo: "Código",
    nome: "Origem",
    detalhe: "Observação",
  },
};

export type DadosItem = {
  codigo: string;
  nome: string;
  detalhe: string;
  documento?: string; // CNPJ/CPF (só números)
  fantasia?: string; // nome fantasia (clientes)
  vendedor?: string; // vendedor do cliente (base do Cronos)
  inativo?: boolean; // só na importação: cliente inativo no Cronos entra como inativo
};

const soNumeros = (s: string | undefined) => (s ?? "").replace(/\D/g, "");
const limpar = (d: DadosItem): DadosItem => ({
  codigo: d.codigo.trim().toUpperCase(),
  nome: d.nome.trim().replace(/\s+/g, " "),
  detalhe: d.detalhe.trim(),
  ...(soNumeros(d.documento) ? { documento: soNumeros(d.documento) } : {}),
  ...(d.fantasia?.trim() ? { fantasia: d.fantasia.trim().replace(/\s+/g, " ") } : {}),
  ...(d.vendedor?.trim() ? { vendedor: d.vendedor.trim().replace(/\s+/g, " ").toUpperCase() } : {}),
  ...(d.inativo ? { inativo: true } : {}),
});

/** Confere antes de salvar. Devolve a mensagem de erro, ou null. */
export function validarItem(lista: ListaAux, d: DadosItem, id?: string): string | null {
  const x = limpar(d);
  if (!x.codigo) return "Informe o código.";
  if (!x.nome) return "Informe a descrição.";
  const repetido = getState().cadastros[lista].find((i) => i.codigo === x.codigo && i.id !== id);
  if (repetido) return `O código ${x.codigo} já existe (${repetido.nome}).`;
  return null;
}

export function criarItem(lista: ListaAux, d: DadosItem): string {
  const erro = validarItem(lista, d);
  if (erro) throw new Error(erro);
  const item: ItemAux = {
    id: uid(),
    ...limpar(d),
    ativo: true,
    criadoEm: agora(),
    historico: [{ data: agora(), usuario: usuario(), acao: "Cadastrado" }],
  };
  setState((s) => ({
    ...s,
    cadastros: { ...s.cadastros, [lista]: [...s.cadastros[lista], item] },
  }));
  return item.id;
}

function alterar(lista: ListaAux, id: string, fn: (i: ItemAux) => ItemAux) {
  setState((s) => ({
    ...s,
    cadastros: {
      ...s.cadastros,
      [lista]: s.cadastros[lista].map((i) => (i.id === id ? fn(i) : i)),
    },
  }));
}

export function editarItem(lista: ListaAux, id: string, d: DadosItem) {
  const erro = validarItem(lista, d, id);
  if (erro) throw new Error(erro);
  const x = limpar(d);
  alterar(lista, id, (i) => {
    const mudou = (["codigo", "nome", "detalhe"] as const)
      .filter((k) => i[k] !== x[k])
      .map((k) => `${k}: "${i[k]}" → "${x[k]}"`);
    if (!mudou.length) return i;
    return {
      ...i,
      ...x,
      historico: [
        ...i.historico,
        { data: agora(), usuario: usuario(), acao: `Editado · ${mudou.join(" · ")}` },
      ],
    };
  });
}

/** Inativa (com motivo) ou reativa. Nunca apaga. */
export function alternarAtivo(lista: ListaAux, id: string, motivo = "") {
  alterar(lista, id, (i) => ({
    ...i,
    ativo: !i.ativo,
    historico: [
      ...i.historico,
      {
        data: agora(),
        usuario: usuario(),
        acao: i.ativo ? `Inativado${motivo ? ` · motivo: ${motivo}` : ""}` : "Reativado",
      },
    ],
  }));
}

/** Itens ativos, para as listas suspensas dos formulários. */
export function opcoes(lista: ListaAux) {
  return getState().cadastros[lista].filter((i) => i.ativo);
}

/* ----------------------------- Planilhas ----------------------------- */

export function exportarLista(lista: ListaAux) {
  const info = INFO_LISTA[lista];
  const linhas = getState().cadastros[lista].map((i) => ({
    Código: i.codigo,
    Descrição: i.nome,
    Detalhe: i.detalhe,
    Situação: i.ativo ? "Ativo" : "Inativo",
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(linhas.length ? linhas : [{ Código: "", Descrição: "", Detalhe: "" }]),
    info.titulo.slice(0, 31),
  );
  XLSX.writeFile(wb, `${lista}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

const chave = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/**
 * Lê uma planilha com Código · Descrição (· Detalhe) e devolve o que vai
 * acontecer: novos, atualizados e recusados. Não grava nada.
 */
export function previaLista(
  lista: ListaAux,
  rows: unknown[][],
  vendedorExtra?: Map<string, string>, // vendedor por código vindo de outra aba (ex.: GERAL)
) {
  const alias = {
    codigo: [
      "codigo",
      "cod",
      "codcliente",
      "codigocliente",
      "endereco",
      "placa",
      "matricula",
      "rota",
    ],
    nome: [
      "descricao",
      "nome",
      "razaosocial",
      "nomefantasia",
      "motivo",
      "tipo",
      "origem",
      "cliente",
      "motorista",
    ],
    detalhe: ["detalhe", "cidade", "observacao", "obs", "telefone", "municipio"],
  };
  const temCodigo = (r: unknown[] | undefined) =>
    !!r && r.some((c) => alias.codigo.includes(chave(c)));
  const hi = rows.slice(0, 20).findIndex(temCodigo);
  if (hi < 0) throw new Error('Não encontrei a coluna "Código" nas primeiras linhas.');
  const head = rows[hi]!.map(chave);
  const col = (k: keyof typeof alias) => head.findIndex((h) => alias[k].includes(h));
  const c = { codigo: col("codigo"), nome: col("nome"), detalhe: col("detalhe") };
  // Clientes: razão social vira o nome; nome fantasia fica guardado à parte
  const cRazao = head.findIndex((h) => h === "razaosocial" || h === "razao");
  let cFantasia = head.findIndex((h) => h === "nomefantasia" || h === "fantasia");
  if (cRazao >= 0) {
    // Base do Cronos: "Nome" é o nome usado no dia a dia (fantasia) e "Razão Social" o oficial
    if (cFantasia < 0) cFantasia = head.findIndex((h) => h === "nome");
    c.nome = cRazao;
  }
  // Base de clientes do Cronos: junta a UF à cidade e deixa de fora os inativos
  const cUf = head.findIndex((h) => h === "uf" || h === "estado");
  const cInativo = head.findIndex((h) => h === "inativo");
  const cStatus = head.findIndex((h) => h === "status" || h === "situacao");
  const inativo = (r: unknown[]) =>
    (cInativo >= 0 && /^(s|sim|true|verdadeiro|1|x)$/i.test(String(r[cInativo] ?? "").trim())) ||
    (cStatus >= 0 && /^inativ/i.test(String(r[cStatus] ?? "").trim()));
  let inativos = 0;
  const cDoc = head.findIndex((h) =>
    ["cgccpf", "cnpjcpf", "cpfcnpj", "cnpj", "cpf", "cgc"].includes(h),
  );
  // Base de clientes: coluna "Vendedor" liga o cliente (loja) ao vendedor dele
  const cVend = head.findIndex((h) => h === "vendedor" || h === "nomevendedor");
  if (c.nome < 0) throw new Error('Não encontrei a coluna "Descrição" (ou Nome).');
  const atuais = getState().cadastros[lista];
  const novos: DadosItem[] = [];
  const atualizados: { id: string; dados: DadosItem }[] = [];
  const recusados: string[] = [];
  const vistos = new Set<string>();
  rows.slice(hi + 1).forEach((r, i) => {
    // Inativo no Cronos (sem venda) também entra — marcado como inativo
    const ehInativo = inativo(r);
    const cidade = c.detalhe >= 0 ? String(r[c.detalhe] ?? "").trim() : "";
    const uf = cUf >= 0 ? String(r[cUf] ?? "").trim() : "";
    const d = limpar({
      codigo: String(r[c.codigo] ?? "").replace(/\.0+$/, ""),
      nome: String(r[c.nome] ?? ""),
      detalhe: cidade && uf ? `${cidade}/${uf}` : cidade || uf,
      documento: cDoc >= 0 ? String(r[cDoc] ?? "") : "",
      fantasia:
        cFantasia >= 0 && cFantasia !== c.nome && String(r[cFantasia] ?? "").trim() !== String(r[c.nome] ?? "").trim()
          ? String(r[cFantasia] ?? "")
          : "",
      vendedor:
        (cVend >= 0 ? String(r[cVend] ?? "").trim() : "") ||
        vendedorExtra?.get(String(r[c.codigo] ?? "").trim().toUpperCase()) ||
        "",
      inativo: ehInativo,
    });
    if (!d.codigo && !d.nome) return;
    if (!d.codigo || !d.nome) {
      recusados.push(`Linha ${hi + i + 2}: falta código ou descrição`);
      return;
    }
    if (vistos.has(d.codigo)) {
      recusados.push(`Linha ${hi + i + 2}: código ${d.codigo} repetido`);
      return;
    }
    vistos.add(d.codigo);
    if (d.inativo) inativos++;
    const atual = atuais.find((x) => x.codigo === d.codigo);
    if (!atual) novos.push(d);
    else if (
      atual.nome !== d.nome ||
      (c.detalhe >= 0 && atual.detalhe !== d.detalhe) ||
      (cDoc >= 0 && (d.documento ?? "") !== (atual.documento ?? "")) ||
      (cFantasia >= 0 && (d.fantasia ?? "") !== (atual.fantasia ?? "")) ||
      ((cVend >= 0 || !!vendedorExtra?.size) && (d.vendedor ?? "") !== (atual.vendedor ?? ""))
    )
      atualizados.push({
        id: atual.id,
        dados: { ...d, detalhe: c.detalhe >= 0 ? d.detalhe : atual.detalhe },
      });
  });
  return { novos, atualizados, recusados, inativos };
}

/**
 * Lê o PDF "Grid de Funcionário" do Cronos. Na lista de motoristas entram
 * somente as pessoas cujo Tipo é Motorista; as outras funções não se misturam.
 */
export function previaPdfFuncionarios(lista: ListaAux, linhas: string[]) {
  const texto = linhas.join("\n");
  const ehFuncionarios =
    /usu[aá]rio web/i.test(texto) && /c[oó]digo/i.test(texto) && /\bnome\b/i.test(texto);
  if (!ehFuncionarios)
    throw new Error(
      "Este PDF não foi reconhecido. Para funcionários, use o relatório Grid de Funcionário do Cronos; os demais cadastros podem ser importados em Excel ou CSV.",
    );
  if (lista !== "motoristas")
    throw new Error('Este PDF é de funcionários. Abra a lista "Motoristas" para importar os motoristas dele.');

  const rows: unknown[][] = [["Código", "Nome"]];
  for (const linha of linhas) {
    // O código do funcionário tem 5 dígitos; isso evita confundir o DDD do
    // telefone (nas páginas seguintes do PDF) com um código de funcionário.
    const m = linha.match(/^\s*(\d{5})\s+(.+?)\s+(Motorista|Separador|Conferente|Supervisor|Vendedor|Outros)\b/i);
    if (m && m[3]!.toLowerCase() === "motorista") rows.push([m[1]!, m[2]!.trim()]);
  }
  if (rows.length === 1)
    throw new Error("Reconheci o relatório de funcionários, mas não encontrei ninguém com o tipo Motorista.");
  return previaLista(lista, rows);
}

export async function lerPlanilhaLista(lista: ListaAux, file: File) {
  if (/\.pdf$/i.test(file.name)) {
    const { linhasPdf } = await import("./analise/leitura");
    return previaPdfFuncionarios(lista, await linhasPdf(file));
  }
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  // Base de clientes: a aba GERAL (COD. + VENDEDOR) completa o vendedor que falta na aba BASE
  const vendedorExtra = new Map<string, string>();
  if (lista === "clientes")
    for (const nome of wb.SheetNames) {
      const ws = wb.Sheets[nome];
      if (!ws) continue;
      const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "", raw: true });
      const hi = rows.slice(0, 10).findIndex((r) => r.some((x) => chave(x) === "vendedor"));
      if (hi < 0) continue;
      const h = rows[hi]!.map(chave);
      const cc = h.findIndex((x) => ["cod", "codigo", "codcliente"].includes(x));
      const cv = h.indexOf("vendedor");
      if (cc < 0) continue;
      for (const r of rows.slice(hi + 1)) {
        const cod = String(r[cc] ?? "").trim().toUpperCase();
        const v = String(r[cv] ?? "").trim();
        if (cod && v && !vendedorExtra.has(cod)) vendedorExtra.set(cod, v);
      }
    }
  // Usa a primeira aba que tenha a coluna "Código" (ex.: aba BASE da base de clientes)
  let ultimoErro: Error | null = null;
  for (const nome of wb.SheetNames) {
    const ws = wb.Sheets[nome];
    if (!ws) continue;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "", raw: true });
    try {
      return previaLista(lista, rows, vendedorExtra);
    } catch (e) {
      ultimoErro = e as Error;
    }
  }
  throw ultimoErro ?? new Error("A planilha está vazia.");
}

/** Grava tudo de uma vez (rápido mesmo com milhares de clientes). */
export function aplicarLista(lista: ListaAux, p: ReturnType<typeof previaLista>) {
  const quando = agora();
  const quem = usuario();
  const novos: ItemAux[] = p.novos.map(({ inativo, ...d }) => ({
    id: uid(),
    ...limpar(d),
    ativo: !inativo,
    criadoEm: quando,
    historico: [{ data: quando, usuario: quem, acao: "Cadastrado (planilha)" }],
  }));
  const edicoes = new Map(
    p.atualizados.map((a) => {
      const { inativo: _i, ...x } = limpar(a.dados);
      return [a.id, x] as const;
    }),
  );
  setState((s) => ({
    ...s,
    cadastros: {
      ...s.cadastros,
      [lista]: [
        ...s.cadastros[lista].map((i) => {
          const x = edicoes.get(i.id);
          if (!x) return i;
          const mudou = (["codigo", "nome", "detalhe", "documento", "fantasia", "vendedor"] as const)
            .filter((k) => i[k] !== x[k])
            .map((k) => `${k}: "${i[k]}" → "${x[k]}"`);
          return mudou.length
            ? {
                ...i,
                ...x,
                historico: [
                  ...i.historico,
                  {
                    data: quando,
                    usuario: quem,
                    acao: `Editado (planilha) · ${mudou.join(" · ")}`,
                  },
                ],
              }
            : i;
        }),
        ...novos,
      ],
    },
  }));
  return p.novos.length + p.atualizados.length;
}
