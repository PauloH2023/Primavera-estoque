/**
 * Saudação do Painel: "Boa tarde, Paulo." + frase do dia + desenho da data
 * comemorativa (troca sozinho: Natal, Ano Novo, Carnaval, Páscoa, Mães, São João,
 * Pais, Independência, Crianças; fora delas, a flor Primavera).
 * Desenhos em traço fino, no estilo constelação, com animação suave.
 */
import { useEffect, useState } from "react";
import { fraseDoDia, ocasiaoDe, saudacaoDoHorario, type Ocasiao } from "@/lib/datas";

const A = "var(--primary)"; // destaque
const L = "currentColor"; // traço

function Ponto({
  x,
  y,
  r = 2,
  d = 0,
  cor = L,
}: {
  x: number;
  y: number;
  r?: number;
  d?: number;
  cor?: string;
}) {
  return (
    <circle
      cx={x}
      cy={y}
      r={r}
      fill={cor}
      className="sd-brilho"
      style={{ animationDelay: `${d}s` }}
    />
  );
}

function Desenho({ id, animar }: { id: Ocasiao; animar: boolean }) {
  switch (id) {
    case "natal":
      return (
        <g className="sd-natal">
          <path
            className="sd-traco"
            d="M80 22 L62 52 L96 50 L52 80 L108 78 L44 108 L116 106"
            fill="none"
            stroke={L}
            strokeWidth="1.3"
          />
          <path
            className="sd-traco"
            d="M50 96 L112 92"
            fill="none"
            stroke={A}
            strokeWidth="1.6"
            style={{ animationDelay: ".6s" }}
          />
          <ellipse cx="80" cy="112" rx="58" ry="9" fill="none" stroke={L} strokeOpacity=".35" />
          {animar && (
            <circle r="2.6" fill={A}>
              <animateMotion
                dur="6s"
                repeatCount="indefinite"
                path="M80 22 L62 52 L96 50 L52 80 L108 78 L44 108 L116 106"
              />
            </circle>
          )}
          <path
            d="M80 8 L82 17 L91 19 L82 21 L80 30 L78 21 L69 19 L78 17 Z"
            fill={L}
            className="sd-estrela"
          />
          {[
            [62, 52, 0],
            [96, 50, 0.3],
            [52, 80, 0.6],
            [108, 78, 0.9],
            [44, 108, 1.2],
            [116, 106, 1.5],
          ].map(([x, y, d]) => (
            <Ponto key={`${x}`} x={x!} y={y!} d={d!} />
          ))}
          {[
            [64, 95],
            [80, 94],
            [96, 93],
          ].map(([x, y], k) => (
            <Ponto key={k} x={x!} y={y!} r={2.6} cor={A} d={k * 0.4} />
          ))}
        </g>
      );
    case "anoNovo":
      return (
        <g className="sd-flutua">
          {[
            [50, 50, 20],
            [104, 40, 24],
            [86, 88, 16],
          ].map(([cx, cy, r], k) => (
            <g
              key={k}
              className="sd-estouro"
              style={{ animationDelay: `${k * 0.8}s`, transformOrigin: `${cx}px ${cy}px` }}
            >
              {Array.from({ length: 10 }, (_, i) => {
                const a = (i / 10) * Math.PI * 2;
                return (
                  <line
                    key={i}
                    x1={cx! + Math.cos(a) * r! * 0.35}
                    y1={cy! + Math.sin(a) * r! * 0.35}
                    x2={cx! + Math.cos(a) * r!}
                    y2={cy! + Math.sin(a) * r!}
                    stroke={k === 1 ? A : L}
                    strokeWidth="1.3"
                    strokeLinecap="round"
                  />
                );
              })}
            </g>
          ))}
          <Ponto x={50} y={50} r={2.5} cor={A} />
          <Ponto x={104} y={40} r={2.5} d={0.5} />
          <Ponto x={86} y={88} r={2.5} cor={A} d={1} />
        </g>
      );
    case "carnaval":
      return (
        <g className="sd-balanca sd-or-mascara">
          <path
            className="sd-traco"
            d="M36 56 Q80 36 124 56 Q122 86 98 84 Q84 82 80 70 Q76 82 62 84 Q38 86 36 56 Z"
            fill="none"
            stroke={L}
            strokeWidth="1.4"
          />
          <ellipse cx="60" cy="64" rx="9" ry="6" fill="none" stroke={A} strokeWidth="1.4" />
          <ellipse cx="100" cy="64" rx="9" ry="6" fill="none" stroke={A} strokeWidth="1.4" />
          <path
            className="sd-traco"
            d="M124 56 Q140 40 132 24"
            fill="none"
            stroke={A}
            strokeWidth="1.3"
          />
          {[
            [30, 30],
            [60, 20],
            [110, 100],
            [140, 80],
            [40, 104],
            [78, 108],
          ].map(([x, y], k) => (
            <Ponto key={k} x={x!} y={y!} r={2.2} cor={k % 2 ? A : L} d={k * 0.3} />
          ))}
        </g>
      );
    case "pascoa":
      return (
        <g className="sd-balanca sd-or-ovo">
          <path
            className="sd-traco"
            d="M80 18 C108 18 120 60 120 80 C120 102 102 114 80 114 C58 114 40 102 40 80 C40 60 52 18 80 18 Z"
            fill="none"
            stroke={L}
            strokeWidth="1.4"
          />
          <path
            className="sd-traco"
            d="M42 72 L54 64 L66 72 L78 64 L90 72 L102 64 L114 72 L118 68"
            fill="none"
            stroke={A}
            strokeWidth="1.5"
            style={{ animationDelay: ".5s" }}
          />
          <Ponto x={60} y={90} cor={A} />
          <Ponto x={80} y={96} d={0.4} />
          <Ponto x={100} y={90} cor={A} d={0.8} />
        </g>
      );
    case "maes":
    case "padrao":
      return (
        <g className="sd-flutua">
          <g className="sd-gira">
            {Array.from({ length: 5 }, (_, i) => {
              const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
              return (
                <ellipse
                  key={i}
                  cx={80 + Math.cos(a) * 18}
                  cy={56 + Math.sin(a) * 18}
                  rx="13"
                  ry="9"
                  transform={`rotate(${(a * 180) / Math.PI} ${80 + Math.cos(a) * 18} ${56 + Math.sin(a) * 18})`}
                  fill="none"
                  stroke={i % 2 ? L : A}
                  strokeWidth="1.3"
                  className="sd-traco"
                  style={{ animationDelay: `${i * 0.2}s` }}
                />
              );
            })}
          </g>
          <circle cx="80" cy="56" r="5" fill={A} className="sd-pulso sd-or-miolo" />
          <path
            className="sd-traco"
            d="M80 74 Q76 96 80 116 M80 98 Q92 88 102 92"
            fill="none"
            stroke={L}
            strokeWidth="1.3"
          />
          {id === "maes" && (
            <path
              d="M118 24 C118 18 126 18 126 24 C126 18 134 18 134 24 C134 31 126 35 126 38 C126 35 118 31 118 24 Z"
              fill={A}
              className="sd-pulso sd-or-coracao"
            />
          )}
          <Ponto x={40} y={30} d={0.3} />
          <Ponto x={122} y={100} d={0.9} />
        </g>
      );
    case "saoJoao":
      return (
        <g>
          <path
            className="sd-traco"
            d="M10 22 Q80 44 150 22"
            fill="none"
            stroke={L}
            strokeWidth="1.1"
          />
          <g className="sd-varal">
            {[24, 44, 64, 84, 104, 124, 140].map((x, k) => {
              const y = 22 + Math.sin((x / 160) * Math.PI) * 18;
              return (
                <path
                  key={x}
                  d={`M${x - 6} ${y} L${x + 6} ${y} L${x} ${y + 12} Z`}
                  fill={k % 2 ? A : "none"}
                  stroke={k % 2 ? A : L}
                  strokeWidth="1.1"
                  className="sd-brilho"
                  style={{ animationDelay: `${k * 0.25}s` }}
                />
              );
            })}
          </g>
          <path
            className="sd-traco"
            d="M54 110 L106 96 M54 96 L106 110"
            stroke={L}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            className="sd-chama"
            d="M80 100 C66 88 72 74 80 62 C82 74 92 76 90 88 C96 82 94 74 94 72 C102 84 96 98 80 100 Z"
            fill="none"
            stroke={A}
            strokeWidth="1.5"
          />
          {[72, 84, 92].map((x, k) => (
            <circle
              key={x}
              cx={x}
              cy={66}
              r={1.5}
              fill={A}
              className="sd-faisca"
              style={{ animationDelay: `${k * 0.7}s` }}
            />
          ))}
          <Ponto x={70} y={56} r={1.6} cor={A} d={0.2} />
          <Ponto x={92} y={50} r={1.6} cor={A} d={0.7} />
        </g>
      );
    case "pais":
      return (
        <g className="sd-balanca sd-or-gravata">
          <path
            className="sd-traco"
            d="M70 20 L90 20 L86 32 L94 92 L80 108 L66 92 L74 32 Z"
            fill="none"
            stroke={L}
            strokeWidth="1.4"
          />
          <path
            className="sd-traco"
            d="M74 32 L86 32 M76 50 L90 44 M75 66 L92 60 M72 82 L93 76"
            fill="none"
            stroke={A}
            strokeWidth="1.3"
            style={{ animationDelay: ".5s" }}
          />
          <Ponto x={40} y={40} d={0.3} />
          <Ponto x={122} y={56} cor={A} d={0.8} />
          <Ponto x={116} y={100} d={1.2} />
        </g>
      );
    case "independencia":
      return (
        <g className="sd-ondula">
          <rect
            x="30"
            y="24"
            width="100"
            height="70"
            rx="3"
            fill="none"
            stroke={L}
            strokeWidth="1.3"
            className="sd-traco"
          />
          <path
            className="sd-traco"
            d="M80 30 L124 59 L80 88 L36 59 Z"
            fill="none"
            stroke={A}
            strokeWidth="1.4"
            style={{ animationDelay: ".4s" }}
          />
          <circle cx="80" cy="59" r="15" fill="none" stroke={L} strokeWidth="1.3" />
          <path d="M66 56 Q80 50 94 60" fill="none" stroke={A} strokeWidth="1.2" />
          <Ponto x={74} y={64} r={1.4} />
          <Ponto x={86} y={66} r={1.4} d={0.5} />
          <line x1="30" y1="94" x2="30" y2="118" stroke={L} strokeWidth="1.3" />
        </g>
      );
    case "criancas":
      return (
        <g className="sd-pipa">
          <path
            className="sd-traco"
            d="M96 14 L124 42 L96 74 L70 42 Z"
            fill="none"
            stroke={L}
            strokeWidth="1.4"
          />
          <path d="M96 14 L96 74 M70 42 L124 42" stroke={A} strokeWidth="1.2" />
          <path
            className="sd-traco"
            d="M96 74 Q84 88 92 98 Q100 108 84 116 Q70 122 58 112"
            fill="none"
            stroke={A}
            strokeWidth="1.3"
            style={{ animationDelay: ".6s" }}
          />
          {[
            [90, 92],
            [80, 112],
            [64, 112],
          ].map(([x, y], k) => (
            <Ponto key={k} x={x!} y={y!} r={2.4} cor={k % 2 ? L : A} d={k * 0.4} />
          ))}
          <Ponto x={34} y={30} d={0.2} />
        </g>
      );
  }
}

export function Saudacao({ nome }: { nome: string }) {
  const [agora, setAgora] = useState<Date | null>(null);
  const [animar, setAnimar] = useState(false);
  useEffect(() => {
    setAgora(new Date());
    setAnimar(!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    const t = setInterval(() => setAgora(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  if (!agora) return <div className="mb-6 h-36" />;
  const oc = ocasiaoDe(agora);
  // Nome configurado em Configurações; o texto padrão ("Auxiliar de Logística") não vira nome
  const primeiroNome = /^auxiliar de log/i.test(nome || "")
    ? ""
    : (nome || "").trim().split(/\s+/)[0] || "";
  const dataTexto = agora.toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return (
    <div className="mb-6 flex items-center justify-between gap-6">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          <span className="h-0.5 w-4 rounded bg-primary" />
          Meu espaço · Produtos Primavera · {dataTexto}
        </div>
        <h2 className="mt-2 font-[family-name:var(--font-display)] text-4xl font-bold tracking-tight md:text-5xl">
          {saudacaoDoHorario(agora.getHours())}
          {primeiroNome ? `, ${primeiroNome}` : ""}.
        </h2>
        <p className="mt-2 max-w-2xl text-base text-muted-foreground">“{fraseDoDia(agora)}”</p>
      </div>
      <figure
        className="hidden shrink-0 flex-col items-center text-muted-foreground/80 sm:flex"
        title={oc.nome || "Primavera"}
      >
        <svg viewBox="0 0 160 124" className="h-28 w-36" aria-hidden="true">
          <Desenho id={oc.id} animar={animar} />
        </svg>
        <figcaption className="mt-1 text-[11px] font-semibold text-muted-foreground">
          {oc.texto}
        </figcaption>
      </figure>
    </div>
  );
}
