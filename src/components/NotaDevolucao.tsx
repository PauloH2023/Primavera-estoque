/**
 * Bipar a NF de devolução (chave de 44 números do DANFE) ou anexar o XML da nota.
 * - Chave: preenche nº/série da NF e o cliente (pelo CNPJ de quem emitiu).
 * - XML: além disso, traz os produtos e quantidades da nota.
 */
import { FileCode2, ScanBarcode } from "lucide-react";
import { useRef, useState } from "react";
import { lerXml } from "@/lib/analise/leitura";
import { clientePorDocumento, formatarCnpj, lerChaveNFe } from "@/lib/nfe";
import type { DadosOcorrencia } from "@/lib/ocorrencias";
import { getState, type ItemOcorrencia } from "@/lib/store";

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

export function NotaDevolucao({
  d,
  setD,
  campo = "nfDevolucao",
  rotulo = "NF de devolução",
  cliente = true,
}: {
  d: DadosOcorrencia;
  setD: (fn: (x: DadosOcorrencia) => DadosOcorrencia) => void;
  /** Onde gravar o nº da nota: NF normal (avaria) ou NF de devolução. */
  campo?: "nf" | "nfDevolucao";
  rotulo?: string;
  /** Preencher o cliente pelo CNPJ de quem emitiu (só faz sentido na devolução). */
  cliente?: boolean;
}) {
  const [bipe, setBipe] = useState("");
  // Chave bipada: o XML anexado depois precisa ser desta mesma nota
  const [chaveBipada, setChaveBipada] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tom: "ok" | "aviso" | "erro"; texto: string } | null>(null);
  const xml = useRef<HTMLInputElement>(null);

  /** Usa a chave: nº/série da nota e o cliente pelo CNPJ. */
  const aplicarChave = (chave: string) => {
    const r = lerChaveNFe(chave);
    if ("erro" in r) {
      setMsg({ tom: "erro", texto: r.erro });
      return null;
    }
    const k = r.ok;
    const cli = cliente ? clientePorDocumento(k.cnpj) : null;
    setD((x) => ({
      ...x,
      [campo]: `${k.numero}${k.serie !== "0" ? ` / série ${k.serie}` : ""}`,
      ...(cli
        ? { clienteNome: cli.nome, clienteCodigo: cli.codigo, vendedor: cli.vendedor || x.vendedor }
        : {}),
    }));
    setMsg({
      tom: cli || !cliente ? "ok" : "aviso",
      texto: `NF ${k.numero} · série ${k.serie} · emitida em ${k.mes} (${k.uf}) por ${formatarCnpj(k.cnpj)}${
        !cliente
          ? ""
          : cli
            ? ` — cliente ${cli.codigo} ${cli.nome}${cli.ativo ? "" : " (inativo no Cronos)"}`
            : " — CNPJ não está na base de clientes (escolha o cliente abaixo)"
      }.`,
    });
    return k;
  };

  const lerArquivoXml = async (f: File) => {
    try {
      const texto = await f.text();
      const doc = lerXml(texto, f.name);
      if (doc.tipo !== "nfe") throw new Error("Esse XML não é de NF-e.");
      // Confere se o XML é da mesma nota que foi bipada
      const chaveXml = doc.chave.replace(/\D/g, "");
      if (chaveBipada && chaveXml !== chaveBipada)
        throw new Error(
          `Esse XML é de outra nota (chave ${chaveXml}). A chave bipada foi ${chaveBipada}. Nada foi preenchido — anexe o XML correto ou bipe a nota de novo.`,
        );
      if (!aplicarChave(chaveXml)) return;
      setChaveBipada(chaveXml);
      const vNF = /<vNF>\s*([\d.]+)\s*<\/vNF>/.exec(texto)?.[1];
      if (vNF) setD((x) => ({ ...x, valorNf: Math.round(Number(vNF) * 100) / 100 }));
      // Destinatário da nota (cliente que comprou): preenche loja, código e vendedor se ainda vazios
      const docDest = /<dest>[\s\S]*?<(?:CNPJ|CPF)>\s*(\d+)/.exec(texto)?.[1];
      const dest = docDest ? clientePorDocumento(docDest) : null;
      if (dest)
        setD((x) =>
          x.clienteNome
            ? { ...x, vendedor: x.vendedor || (x.clienteCodigo === dest.codigo ? dest.vendedor ?? "" : "") }
            : { ...x, clienteNome: dest.nome, clienteCodigo: dest.codigo, vendedor: x.vendedor || dest.vendedor || "" },
        );
      // Data de emissão da nota (dhEmi ou dEmi do XML)
      const emi = /<(?:dhEmi|dEmi)>\s*(\d{4}-\d{2}-\d{2})/.exec(texto)?.[1];
      if (emi) setD((x) => ({ ...x, emissaoNf: emi }));
      // Produtos da nota → produtos do app (pelo código; se não achar, pelo nome)
      const produtos = Object.values(getState().produtos);
      const porNome = new Map(produtos.map((p) => [norm(p.nome), p]));
      const achados: ItemOcorrencia[] = [];
      const faltam: string[] = [];
      for (const i of doc.itens) {
        const p = getState().produtos[i.codigo] ?? porNome.get(norm(i.nome));
        if (!p) {
          faltam.push(`${i.codigo} ${i.nome} (${i.qtd} ${i.unidade})`);
          continue;
        }
        const ex = achados.find((a) => a.codigo === p.codigo);
        if (ex) ex.quantidade += i.qtd;
        else
          achados.push({
            codigo: p.codigo,
            nome: p.nome,
            unidade: p.unidade,
            quantidade: i.qtd,
            total: true,
            valorUnit: p.preco ?? null,
          });
      }
      setD((x) => {
        const itens = [...x.itens];
        for (const a of achados) {
          const e = itens.find((y) => y.codigo === a.codigo);
          if (e) e.quantidade = a.quantidade;
          else itens.push(a);
        }
        return { ...x, itens };
      });
      setMsg((m) => ({
        tom: faltam.length ? "aviso" : "ok",
        texto: `${m?.texto ?? ""} Produtos da nota: ${achados.length} incluído(s) na etapa de produtos${
          faltam.length
            ? ` · ${faltam.length} sem correspondência no app: ${faltam.join("; ")}`
            : ""
        }.`,
      }));
    } catch (e) {
      setMsg({ tom: "erro", texto: (e as Error).message });
    }
  };

  return (
    <div className="rounded-xl border border-dashed p-3 md:col-span-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            className="input w-96 pl-9 font-mono"
            placeholder={`Bipe a chave da ${rotulo} (código de barras do DANFE)`}
            aria-label={`Chave de acesso da ${rotulo}`}
            value={bipe}
            onChange={(e) => setBipe(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                const k = aplicarChave(bipe);
                if (k) {
                  setChaveBipada(k.chave);
                  setBipe("");
                }
              }
            }}
          />
        </div>
        <input
          ref={xml}
          type="file"
          accept=".xml"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void lerArquivoXml(f);
          }}
        />
        <button type="button" className="btn-secondary" onClick={() => xml.current?.click()}>
          <FileCode2 className="h-4 w-4" /> Anexar XML da nota (traz os produtos)
        </button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        O bipe preenche o nº da NF{cliente ? " e o cliente (pelo CNPJ)" : ""}. Os produtos e
        quantidades só vêm com o XML da nota — e o XML precisa ser da mesma chave bipada.
      </p>
      {msg && (
        <p
          className={`mt-2 text-sm ${msg.tom === "ok" ? "text-ok" : msg.tom === "aviso" ? "text-warning" : "text-critical"}`}
        >
          {msg.texto}
        </p>
      )}
    </div>
  );
}
