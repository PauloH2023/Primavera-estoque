/**
 * Testes da tela de bloqueio (src/components/Login.tsx).
 * Cobre os 4 modos: criar (primeira vez), entrar (desbloqueio),
 * esqueci (remover o bloqueio) e sucesso.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { Login } from "@/components/Login";
import { criarBloqueio, temBloqueio } from "@/lib/lock";

/** Chave dos dados de estoque (não pode ser tocada pelo bloqueio). */
const CHAVE_DADOS = "lyra-estoque-v1";

beforeEach(() => {
  localStorage.clear();
});

/** Digita o PIN nas 4 bolinhas do grupo indicado pelo rótulo. */
function digitarPin(rotulo: RegExp, pin: string) {
  const caixas = screen.getAllByLabelText(rotulo);
  expect(caixas).toHaveLength(4);
  pin.split("").forEach((d, i) => {
    fireEvent.change(caixas[i]!, { target: { value: d } });
  });
}

describe("tela de bloqueio", () => {
  it("na primeira vez, mostra a criação do bloqueio", async () => {
    render(<Login onDesbloqueado={() => {}} />);
    expect(await screen.findByText("Crie seu bloqueio.")).toBeInTheDocument();
    expect(screen.getByLabelText("Seu nome (opcional)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Criar bloqueio/ })).toBeInTheDocument();
  });

  it("com bloqueio, mostra o desbloqueio", async () => {
    criarBloqueio("1234", "Paulo");
    render(<Login onDesbloqueado={() => {}} />);
    expect(await screen.findByText("Digite seu PIN para entrar.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Esqueci o PIN/ })).toBeInTheDocument();
    // O nome salvo aparece no cartão do painel visual.
    expect(screen.getByText("Paulo")).toBeInTheDocument();
  });

  it("PIN errado mostra erro e não desbloqueia", async () => {
    const entrar = vi.fn();
    criarBloqueio("1234", "");
    render(<Login onDesbloqueado={entrar} />);
    await screen.findByText("Digite seu PIN para entrar.");
    digitarPin(/PIN — número \d/, "0000");
    expect(await screen.findByText("PIN errado. Tente de novo.")).toBeInTheDocument();
    expect(entrar).not.toHaveBeenCalled();
  });

  it("PIN certo desbloqueia", async () => {
    const entrar = vi.fn();
    criarBloqueio("1234", "");
    render(<Login onDesbloqueado={entrar} />);
    await screen.findByText("Digite seu PIN para entrar.");
    digitarPin(/PIN — número \d/, "1234");
    await vi.waitFor(() => expect(entrar).toHaveBeenCalled());
  });

  it("criar o bloqueio do início ao fim e entrar no app", async () => {
    const entrar = vi.fn();
    render(<Login onDesbloqueado={entrar} />);
    await screen.findByText("Crie seu bloqueio.");
    fireEvent.change(screen.getByLabelText("Seu nome (opcional)"), {
      target: { value: "Paulo" },
    });
    digitarPin(/PIN novo — número \d/, "1234");
    digitarPin(/Confirmar PIN — número \d/, "1234");
    fireEvent.click(screen.getByRole("button", { name: /Criar bloqueio/ }));
    expect(await screen.findByText("Tudo certo.")).toBeInTheDocument();
    expect(temBloqueio()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Entrar no app/ }));
    expect(entrar).toHaveBeenCalled();
  });

  it("PINs diferentes na criação mostram erro", async () => {
    render(<Login onDesbloqueado={() => {}} />);
    await screen.findByText("Crie seu bloqueio.");
    digitarPin(/PIN novo — número \d/, "1234");
    digitarPin(/Confirmar PIN — número \d/, "0000");
    fireEvent.click(screen.getByRole("button", { name: /Criar bloqueio/ }));
    expect(await screen.findByText("Os PINs não são iguais. Digite de novo.")).toBeInTheDocument();
    expect(temBloqueio()).toBe(false);
  });

  it("esqueci o PIN remove só o bloqueio e não apaga os dados", async () => {
    localStorage.setItem(CHAVE_DADOS, JSON.stringify({ teste: 1 }));
    criarBloqueio("1234", "");
    render(<Login onDesbloqueado={() => {}} />);
    await screen.findByText("Digite seu PIN para entrar.");
    fireEvent.click(screen.getByRole("button", { name: /Esqueci o PIN/ }));
    expect(await screen.findByText("Esqueceu o PIN?")).toBeInTheDocument();
    expect(screen.getByText(/NÃO são apagados/)).toBeInTheDocument();
    // O botão só libera depois de confirmar que entendeu.
    const remover = screen.getByRole("button", { name: /remover o bloqueio/ });
    expect(remover).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(remover).not.toBeDisabled();
    fireEvent.click(remover);
    expect(await screen.findByText("Crie seu bloqueio.")).toBeInTheDocument();
    expect(screen.getByText("Bloqueio removido. Crie um PIN novo para proteger o app.")).toBeInTheDocument();
    expect(temBloqueio()).toBe(false);
    expect(localStorage.getItem(CHAVE_DADOS)).toBe(JSON.stringify({ teste: 1 }));
  });
});
