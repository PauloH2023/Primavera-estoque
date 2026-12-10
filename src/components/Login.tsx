/**
 * ============================================================================
 * Tela de bloqueio local — padrão de login do PH (cartão dividido
 * "Afterglow": painel visual + formulário), com as cores e fontes do
 * Primavera Estoque (vinho, vermelho, âmbar; Space Grotesk + Inter).
 *
 * Modos (iguais aos do login-modelo): entrar (desbloquear com o PIN),
 * criar (primeira vez: cria o PIN local), esqueci (remove o bloqueio) e
 * sucesso (depois de criar o bloqueio).
 *
 * Diferença honesta em relação ao modelo: aqui NÃO há abas Entrar/Criar
 * conta. Com bloqueio já criado, uma aba "Criar" deixaria qualquer pessoa
 * trocar o PIN sem saber o atual — por isso cada estado mostra só o seu
 * caminho. O bloqueio é local (PIN de 4 números, só o hash com sal fica
 * guardado — ver src/lib/lock.ts) e NÃO protege os dados de quem tem
 * acesso a este computador ou navegador.
 * ============================================================================
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CircleCheck,
  KeyRound,
  LockKeyhole,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import {
  criarBloqueio,
  lerBloqueio,
  pinValido,
  removerBloqueio,
  verificarPin,
  TAMANHO_PIN,
} from "@/lib/lock";

/* ==================================================================
   ★ TEXTOS DA TELA DE LOGIN — TUDO EM UM LUGAR SÓ, AQUI NO TOPO ★
   Todos os textos que a pessoa vê na tela estão só neste bloco:
   títulos, botões, nomes dos campos, avisos de erro e de sucesso.
   Para mudar qualquer frase, mude SÓ aqui — a tela inteira atualiza
   sozinha. Não há texto da tela espalhado no resto do código.
   ================================================================== */
const TEXTOS = {
  tituloEntrar: "Digite seu PIN para entrar.",
  tituloCriar: "Crie seu bloqueio.",
  tituloEsqueci: "Esqueceu o PIN?",
  textoEntrar: "O bloqueio protege este computador. Digite o PIN de 4 números.",
  textoCriar: "Na primeira vez, crie um PIN de 4 números. Ele fica só neste computador.",
  textoEsqueci: "Não há recuperação por e-mail nem por servidor: o bloqueio vive só neste computador.",
  campoNome: "Seu nome (opcional)",
  exemploNome: "Seu nome",
  campoPin: "PIN de 4 números",
  campoPinNovo: "Crie um PIN de 4 números",
  campoConfirmarPin: "Repita o PIN",
  botaoEntrar: "Entrar",
  botaoCriar: "Criar bloqueio",
  botaoRemover: "Sim, remover o bloqueio",
  botaoVoltarEntrar: "Voltar para entrar",
  botaoEntrarApp: "Entrar no app",
  linkEsqueci: "Esqueci o PIN",
  seloEntrar: "ACESSO LOCAL",
  seloCriar: "PRIMEIRO ACESSO",
  seloEsqueci: "RECUPERAÇÃO LOCAL",
  seloSucesso: "CONFIRMADO",
  cartaoEdicao: "EDIÇÃO 01",
  cartaoNomePadrao: "Usuário deste computador",
  sucessoTitulo: "Tudo certo.",
  sucessoTextoCriar: "Bloqueio criado. Só você entra neste computador com o seu PIN.",
  erroPinCurto: "Digite os 4 números do PIN.",
  erroPinsDiferentes: "Os PINs não são iguais. Digite de novo.",
  erroPinErrado: "PIN errado. Tente de novo.",
  erroBloqueado: "Muitas tentativas erradas. Aguarde {segundos}s e tente de novo.",
  avisoReset: "Isso remove o bloqueio deste computador. Seus dados de estoque NÃO são apagados.",
  avisoResetFeito: "Bloqueio removido. Crie um PIN novo para proteger o app.",
  confirmarReset: "Entendi: só o bloqueio será removido, meus dados continuam salvos.",
  painelTitulo: "Seu estoque sob controle.",
  painelTexto:
    "Conferência, inventário, ajustes e prioridades — tudo em um só lugar, só neste computador.",
  limiteNota:
    "O bloqueio impede abrir o app na tela. Não protege os dados de quem tem acesso a este computador ou navegador.",
  carregando: "Carregando…",
} as const;

type Modo = "entrar" | "criar" | "esqueci" | "sucesso";

const PIN_VAZIO: string[] = ["", "", "", ""];

/* ------------------------------------------------------------------ */
/* Entrada de PIN em 4 bolinhas (igual à tela de código do modelo):   */
/* avança sozinho, volta com backspace, aceita colar os 4 números.    */
/* ------------------------------------------------------------------ */
function EntradaPin({
  valor,
  onMudar,
  desativado,
  comErro,
  focoAutomatico,
  rotulo,
}: {
  valor: string[];
  onMudar: (valor: string[]) => void;
  desativado?: boolean | undefined;
  comErro?: boolean | undefined;
  focoAutomatico?: boolean | undefined;
  rotulo: string;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (focoAutomatico) refs.current[0]?.focus();
  }, [focoAutomatico]);

  const trocar = (indice: number, texto: string) => {
    const digito = texto.replace(/\D/g, "").slice(-1);
    if (!digito) return;
    const novo = [...valor];
    novo[indice] = digito;
    onMudar(novo);
    if (indice < TAMANHO_PIN - 1) refs.current[indice + 1]?.focus();
  };

  const apagar = (indice: number) => {
    const novo = [...valor];
    if (novo[indice]) {
      novo[indice] = "";
      onMudar(novo);
      return;
    }
    if (indice > 0) {
      refs.current[indice - 1]?.focus();
      novo[indice - 1] = "";
      onMudar(novo);
    }
  };

  const colar = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const numeros = (e.clipboardData?.getData("text") ?? "")
      .replace(/\D/g, "")
      .slice(0, TAMANHO_PIN);
    if (!numeros) return;
    const novo = Array.from({ length: TAMANHO_PIN }, (_, i) => numeros[i] ?? "");
    onMudar(novo);
    refs.current[Math.min(numeros.length, TAMANHO_PIN - 1)]?.focus();
  };

  return (
    <div className="login-digitos" role="group" aria-label={rotulo}>
      {valor.map((digito, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          className={`login-digito${digito ? " preenchido" : ""}${comErro ? " erro" : ""}`}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={1}
          value={digito}
          disabled={desativado}
          aria-label={`${rotulo} — número ${i + 1}`}
          onChange={(e) => trocar(i, e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Backspace") {
              e.preventDefault();
              apagar(i);
            } else if (e.key === "ArrowLeft" && i > 0) {
              refs.current[i - 1]?.focus();
            } else if (e.key === "ArrowRight" && i < TAMANHO_PIN - 1) {
              refs.current[i + 1]?.focus();
            }
          }}
          onPaste={colar}
        />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tela de bloqueio.                                                  */
/* ------------------------------------------------------------------ */
export function Login({ onDesbloqueado }: { onDesbloqueado: () => void }) {
  const [pronto, setPronto] = useState(false);
  const [modo, setModo] = useState<Modo>("criar");
  const [nome, setNome] = useState("");
  const [pin, setPin] = useState<string[]>(PIN_VAZIO);
  const [pinConfirmar, setPinConfirmar] = useState<string[]>(PIN_VAZIO);
  const [status, setStatus] = useState<{ texto: string; erro: boolean } | null>(null);
  const [confirmarReset, setConfirmarReset] = useState(false);
  const [logoOk, setLogoOk] = useState(true);
  const [mascoteOk, setMascoteOk] = useState(true);
  const cartaoRef = useRef<HTMLDivElement>(null);

  // Só no navegador (nunca no servidor): decide se abre em "entrar"
  // (já tem bloqueio) ou "criar" (primeira vez).
  useEffect(() => {
    const b = lerBloqueio();
    setModo(b ? "entrar" : "criar");
    setNome(b?.nome ?? "");
    setPronto(true);
  }, []);

  const pinCompleto = pin.every((d) => d !== "");
  const pinConfirmarCompleto = pinConfirmar.every((d) => d !== "");
  const nomeCartao = nome.trim() || TEXTOS.cartaoNomePadrao;

  const selo =
    modo === "entrar"
      ? TEXTOS.seloEntrar
      : modo === "criar"
        ? TEXTOS.seloCriar
        : modo === "esqueci"
          ? TEXTOS.seloEsqueci
          : TEXTOS.seloSucesso;

  const titulo =
    modo === "entrar"
      ? TEXTOS.tituloEntrar
      : modo === "criar"
        ? TEXTOS.tituloCriar
        : TEXTOS.tituloEsqueci;
  const descricao =
    modo === "entrar"
      ? TEXTOS.textoEntrar
      : modo === "criar"
        ? TEXTOS.textoCriar
        : TEXTOS.textoEsqueci;

  const irPara = (novo: Modo) => {
    setStatus(null);
    setPin(PIN_VAZIO);
    setPinConfirmar(PIN_VAZIO);
    setConfirmarReset(false);
    setModo(novo);
  };

  const enviarEntrar = useCallback(() => {
    const codigo = pin.join("");
    if (!pinValido(codigo)) {
      setStatus({ texto: TEXTOS.erroPinCurto, erro: true });
      return;
    }
    const r = verificarPin(codigo);
    if (r.ok) {
      onDesbloqueado();
      return;
    }
    if (r.motivo === "bloqueado") {
      setStatus({
        texto: TEXTOS.erroBloqueado.replace("{segundos}", String(r.segundosRestantes)),
        erro: true,
      });
    } else if (r.motivo === "pin-errado") {
      setStatus({ texto: TEXTOS.erroPinErrado, erro: true });
    } else {
      setStatus({ texto: TEXTOS.erroPinCurto, erro: true });
    }
    setPin(PIN_VAZIO);
  }, [pin, onDesbloqueado]);

  // No desbloqueio, completou os 4 números e já tenta entrar sozinho.
  useEffect(() => {
    if (modo === "entrar" && pinCompleto && pronto) enviarEntrar();
  }, [modo, pinCompleto, pronto, enviarEntrar]);

  const enviarCriar = () => {
    const codigo = pin.join("");
    const confirmar = pinConfirmar.join("");
    if (!pinValido(codigo)) {
      setStatus({ texto: TEXTOS.erroPinCurto, erro: true });
      return;
    }
    if (codigo !== confirmar) {
      setStatus({ texto: TEXTOS.erroPinsDiferentes, erro: true });
      setPinConfirmar(PIN_VAZIO);
      return;
    }
    try {
      criarBloqueio(codigo, nome);
    } catch {
      setStatus({ texto: TEXTOS.erroPinCurto, erro: true });
      return;
    }
    setStatus(null);
    setModo("sucesso");
  };

  const enviarReset = () => {
    removerBloqueio();
    setPin(PIN_VAZIO);
    setPinConfirmar(PIN_VAZIO);
    setNome("");
    setConfirmarReset(false);
    setStatus({ texto: TEXTOS.avisoResetFeito, erro: false });
    setModo("criar");
  };

  // Brilho do cartão segue o mouse (igual ao modelo).
  const seguirMouse = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = cartaoRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--lx", `${(20 + ((e.clientX - r.left) / r.width) * 60).toFixed(1)}%`);
    el.style.setProperty("--ly", `${(20 + ((e.clientY - r.top) / r.height) * 60).toFixed(1)}%`);
  };

  if (!pronto) {
    return (
      <div className="login-pagina">
        <p className="login-desc">{TEXTOS.carregando}</p>
      </div>
    );
  }

  return (
    <div className="login-pagina">
      <div ref={cartaoRef} className="login-card" onPointerMove={seguirMouse}>
        {/* Painel visual (vinho, com logo, cartão de membro e mascote) */}
        <aside className="login-visual">
          <div className="login-wash" aria-hidden="true" />
          {logoOk ? (
            <img
              src="/logo-primavera.png"
              alt="Primavera"
              className="login-logo"
              onError={() => setLogoOk(false)}
            />
          ) : (
            <span className="login-kicker">PRIMAVERA · STOCK MANAGEMENT</span>
          )}
          <div className="login-pass">
            <div className="login-pass-row">
              <span>PRIMAVERA ESTOQUE</span>
              <span className="login-pass-badge">{selo}</span>
            </div>
            <p className="login-pass-nome">{nomeCartao}</p>
            <div className="login-pass-row">
              <span>{TEXTOS.cartaoEdicao}</span>
              <span className="login-pass-dot" aria-hidden="true" />
            </div>
          </div>
          <div className="login-base">
            {mascoteOk && (
              <img
                src="/mascote/mascote-primavera.png"
                alt=""
                className="login-mascote"
                onError={() => setMascoteOk(false)}
              />
            )}
            <div>
              <h2 className="login-titulo">{TEXTOS.painelTitulo}</h2>
              <p className="login-texto">{TEXTOS.painelTexto}</p>
            </div>
          </div>
        </aside>

        {/* Formulário */}
        <div className="login-auth">
          <div className="login-box">
            {modo === "sucesso" ? (
              <>
                <CircleCheck className="login-icone-sucesso" aria-hidden="true" />
                <h1 className="login-titulo-form">{TEXTOS.sucessoTitulo}</h1>
                <p className="login-desc">{TEXTOS.sucessoTextoCriar}</p>
                <button
                  type="button"
                  className="btn-primary h-12 w-full"
                  onClick={onDesbloqueado}
                >
                  {TEXTOS.botaoEntrarApp}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </>
            ) : (
              <>
                <h1 className="login-titulo-form">{titulo}</h1>
                <p className="login-desc">{descricao}</p>

                {modo === "criar" && (
                  <>
                    <label className="login-rotulo" htmlFor="login-nome">
                      {TEXTOS.campoNome}
                    </label>
                    <input
                      id="login-nome"
                      className="input mb-3 w-full"
                      type="text"
                      value={nome}
                      placeholder={TEXTOS.exemploNome}
                      onChange={(e) => setNome(e.target.value)}
                    />
                    <span className="login-rotulo">{TEXTOS.campoPinNovo}</span>
                    <EntradaPin
                      valor={pin}
                      onMudar={(v) => {
                        setPin(v);
                        setStatus(null);
                      }}
                      comErro={status?.erro}
                      rotulo="PIN novo"
                    />
                    <span className="login-rotulo">{TEXTOS.campoConfirmarPin}</span>
                    <EntradaPin
                      valor={pinConfirmar}
                      onMudar={(v) => {
                        setPinConfirmar(v);
                        setStatus(null);
                      }}
                      comErro={status?.erro}
                      rotulo="Confirmar PIN"
                    />
                  </>
                )}

                {modo === "entrar" && (
                  <>
                    <span className="login-rotulo">{TEXTOS.campoPin}</span>
                    <EntradaPin
                      valor={pin}
                      onMudar={(v) => {
                        setPin(v);
                        setStatus(null);
                      }}
                      comErro={status?.erro}
                      focoAutomatico
                      rotulo="PIN"
                    />
                  </>
                )}

                {modo === "esqueci" && (
                  <div className="login-aviso">
                    <p className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{TEXTOS.textoEsqueci}</span>
                    </p>
                    <p className="mt-2 font-semibold">{TEXTOS.avisoReset}</p>
                    <p className="mt-2">{TEXTOS.limiteNota}</p>
                    <label className="mt-3 flex cursor-pointer items-start gap-2 font-medium">
                      <input
                        type="checkbox"
                        checked={confirmarReset}
                        onChange={(e) => setConfirmarReset(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>{TEXTOS.confirmarReset}</span>
                    </label>
                  </div>
                )}

                {status && (
                  <p className={`login-status${status.erro ? " erro" : ""}`} role="status">
                    {status.texto}
                  </p>
                )}

                {modo === "entrar" && (
                  <>
                    <button
                      type="button"
                      className="btn-primary h-12 w-full"
                      disabled={!pinCompleto}
                      onClick={enviarEntrar}
                    >
                      <LockKeyhole className="h-4 w-4" />
                      {TEXTOS.botaoEntrar}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost mx-auto mt-2 flex"
                      onClick={() => irPara("esqueci")}
                    >
                      <KeyRound className="h-4 w-4" />
                      {TEXTOS.linkEsqueci}
                    </button>
                  </>
                )}

                {modo === "criar" && (
                  <button
                    type="button"
                    className="btn-primary h-12 w-full"
                    disabled={!pinCompleto || !pinConfirmarCompleto}
                    onClick={enviarCriar}
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {TEXTOS.botaoCriar}
                  </button>
                )}

                {modo === "esqueci" && (
                  <>
                    <button
                      type="button"
                      className="btn-danger h-12 w-full"
                      disabled={!confirmarReset}
                      onClick={enviarReset}
                    >
                      <RotateCcw className="h-4 w-4" />
                      {TEXTOS.botaoRemover}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost mx-auto mt-2 flex"
                      onClick={() => irPara("entrar")}
                    >
                      {TEXTOS.botaoVoltarEntrar}
                    </button>
                  </>
                )}

                {modo !== "esqueci" && <p className="login-rodape">{TEXTOS.limiteNota}</p>}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
