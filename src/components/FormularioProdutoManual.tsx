/**
 * Formulário de cadastro manual de produto.
 * Aparece dentro da tela onde o produto não foi encontrado (Ajustes, Avarias,
 * Devoluções, Conferência, Recebimento) e na tela de Estoque, sempre com o
 * termo digitado já pré-preenchido (número → código, letras → nome).
 * Depois de salvar, a tela continua de onde parou com o produto novo.
 */
import { useState } from "react";
import { Check, PackagePlus, X } from "lucide-react";
import { lerValorReais } from "@/components/CampoValorNf";
import {
  cadastrarProdutoManual,
  termoInicial,
  type DadosProdutoManual,
} from "@/lib/cadastroManual";
import type { Product } from "@/lib/store";

export function FormularioProdutoManual({
  termo,
  onSalvar,
  onCancelar,
}: {
  /** O que a pessoa digitou ou bipou (pré-preenche código ou nome). */
  termo?: string;
  /** Chamado com o produto criado (a tela continua o trabalho com ele). */
  onSalvar: (p: Product) => void;
  onCancelar: () => void;
}) {
  const ini = termoInicial(termo ?? "");
  const [codigo, setCodigo] = useState(ini.codigo);
  const [nome, setNome] = useState(ini.nome);
  const [unidade, setUnidade] = useState("");
  const [grupo, setGrupo] = useState("");
  const [preco, setPreco] = useState("");
  const [gtin, setGtin] = useState("");
  const [erro, setErro] = useState("");

  const salvar = () => {
    let precoNum: number | null = null;
    if (preco.trim()) {
      const v = lerValorReais(preco);
      if (v === undefined) return setErro("Preço inválido: use só números (ex.: 12,50).");
      precoNum = v;
    }
    const dados: DadosProdutoManual = { codigo, nome, unidade, grupo, preco: precoNum, gtin };
    const r = cadastrarProdutoManual(dados);
    if ("erro" in r) return setErro(r.erro);
    onSalvar(r.produto);
  };

  return (
    <section className="card mt-3 border-2 border-primary/30 p-5">
      <div className="eyebrow flex items-center gap-2">
        <PackagePlus className="h-4 w-4" /> Novo produto
      </div>
      <h3 className="mt-1 text-lg font-bold">Cadastrar produto manualmente</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        O produto entra na base com saldo 0 — o saldo certo vem do Chronos na próxima importação.
        Se informar o código de barras, depois dá para bipar e o app acha o produto.
      </p>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <label className="text-sm">
          <span className="text-muted-foreground">Código *</span>
          <input
            className="input mt-1 w-full font-mono"
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            placeholder="ex.: 1234"
            autoFocus
          />
        </label>
        <label className="text-sm">
          <span className="text-muted-foreground">Nome *</span>
          <input
            className="input mt-1 w-full"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="ex.: PIMENTA DO REINO 20G"
          />
        </label>
        <label className="text-sm">
          <span className="text-muted-foreground">Unidade *</span>
          <input
            className="input mt-1 w-full font-mono"
            value={unidade}
            onChange={(e) => setUnidade(e.target.value)}
            placeholder="UN, CX, PCT, FD…"
          />
        </label>
        <label className="text-sm">
          <span className="text-muted-foreground">Grupo (opcional)</span>
          <input
            className="input mt-1 w-full"
            value={grupo}
            onChange={(e) => setGrupo(e.target.value)}
            placeholder="ex.: 01.01 Temperos"
          />
        </label>
        <label className="text-sm">
          <span className="text-muted-foreground">Preço de venda (opcional)</span>
          <input
            className="input mt-1 w-full font-mono"
            value={preco}
            onChange={(e) => setPreco(e.target.value)}
            placeholder="R$ 0,00"
            inputMode="decimal"
          />
        </label>
        <label className="text-sm">
          <span className="text-muted-foreground">Código de barras / GTIN (opcional)</span>
          <input
            className="input mt-1 w-full font-mono"
            value={gtin}
            onChange={(e) => setGtin(e.target.value)}
            placeholder="só números, 6 a 14 dígitos"
            inputMode="numeric"
          />
        </label>
      </div>
      {erro && <p className="mt-3 rounded bg-critical-soft p-2 text-sm text-critical">{erro}</p>}
      <div className="mt-4 flex gap-2">
        <button className="btn-primary" onClick={salvar}>
          <Check className="h-4 w-4" /> Salvar produto
        </button>
        <button className="btn-secondary" onClick={onCancelar}>
          <X className="h-4 w-4" /> Cancelar
        </button>
      </div>
    </section>
  );
}
