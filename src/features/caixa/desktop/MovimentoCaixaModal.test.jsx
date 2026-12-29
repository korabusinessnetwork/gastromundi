// @vitest-environment jsdom
//
// F005 — sangria e suprimento.
//
// O que este arquivo protege: o caminho onde dinheiro sai fisicamente da
// gaveta. Três coisas não podem regredir aqui.
//
//   1. O botão só habilita com o formulário válido, e o motivo do bloqueio
//      fica escrito na tela (Princípio nº 1: prevenir, não avisar depois).
//   2. Sangria acima do limite do estabelecimento pede a senha de um gerente
//      ou admin, para qualquer cargo (decisão do dono, rodada 208). A janela
//      pede só a senha; quem confere e descobre o dono dela é o banco
//      (registrar_movimento_caixa, migration 20270210), e a recusa volta para
//      o campo da senha.
//   3. Falha na gravação MANTÉM o modal aberto. Se ele fechasse, o operador
//      levaria o dinheiro ao cofre achando que registrou, e a gaveta e o
//      sistema se separariam em silêncio até o fechamento acusar falta.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, fireEvent, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/features/impressao/dados/impressao", () => ({
  buscarConfigImpressao: vi.fn(() => Promise.resolve({ data: {} })),
  montarComprovanteMovimento: vi.fn(() => ({ linhas: [] })),
}));
vi.mock("@/features/impressao/regras/drivers", () => ({
  imprimirDocumento: vi.fn(() => Promise.resolve({ error: null })),
}));

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

import { montarComprovanteMovimento } from "@/features/impressao/dados/impressao";
import { setAppMock } from "@/test/mockApp";
import {
  SENHA_RECUSADA_NA_RETIRADA,
  CAIXA_FECHADO,
  MOVIMENTO_SEM_INTERNET,
  senhaNecessaria,
} from "@/features/caixa/regras/movimentoNoBanco";
import MovimentoCaixaModal from "./MovimentoCaixaModal";

const campoValor  = () => document.querySelector(".movimento-caixa__input");
const campoMotivo = () => document.querySelector(".movimento-caixa__textarea");
const campoSenha  = () => document.querySelector(".movimento-caixa__senha");
const seletorGerente = () => document.querySelector(".movimento-caixa__select");
const erroDaSenha = () => document.querySelector(".movimento-caixa__autorizacao [role='alert']");
const aviso     = () => document.querySelector(".movimento-caixa__aviso");
const botao     = () => document.querySelector(".movimento-caixa__botao-confirmar");
const pendencia = () => document.querySelector(".movimento-caixa__pendencia");
const erro      = () => document.querySelector(".movimento-caixa__erro");
const botoesTipo = () => [...document.querySelectorAll(".movimento-caixa__tipo")];
// Passo de sucesso: o modal vira o comprovante e só fecha no "Concluir".
const botaoConcluir = () => [...document.querySelectorAll("button")].find(b => b.textContent.trim() === "Concluir");

function montar(props = {}) {
  const onConfirm = props.onConfirm ?? vi.fn(() => Promise.resolve({ error: null }));
  const onClose   = props.onClose   ?? vi.fn();
  const utils = render(
    <MovimentoCaixaModal
      disponivel={500}
      limite={200}
      {...props}
      onConfirm={onConfirm}
      onClose={onClose}
    />,
  );
  return { ...utils, onConfirm, onClose };
}

/** Preenche o formulário como o operador faria. */
function preencher({ valor, motivo, tipo }) {
  if (tipo === "suprimento") fireEvent.click(botoesTipo()[1]);
  if (valor !== undefined)  fireEvent.change(campoValor(),  { target: { value: String(valor) } });
  if (motivo !== undefined) fireEvent.change(campoMotivo(), { target: { value: motivo } });
}

beforeEach(() => {
  setAppMock();
  montarComprovanteMovimento.mockClear();
});

describe("MovimentoCaixaModal, o botão diz por que não dá para confirmar", () => {
  it("abre bloqueado, explicando que falta o valor", () => {
    montar();
    expect(botao()).toBeDisabled();
    expect(pendencia().textContent).toContain("Digite quanto está saindo");
  });

  it("valor sem motivo continua bloqueado, o motivo é o que a conferência lê", () => {
    montar();
    preencher({ valor: "50" });

    expect(botao()).toBeDisabled();
    expect(pendencia().textContent).toContain("Escreva o motivo");
  });

  it("sangria acima do dinheiro na gaveta é bloqueada, com o valor disponível na mensagem", () => {
    montar({ disponivel: 80 });
    preencher({ valor: "100", motivo: "cofre" });

    expect(botao()).toBeDisabled();
    expect(pendencia().textContent).toContain("80,00");
  });

  it("sangria exatamente igual ao disponível passa, deixar a gaveta em zero é legítimo", () => {
    montar({ disponivel: 80 });
    preencher({ valor: "80", motivo: "levado ao cofre" });

    expect(botao()).not.toBeDisabled();
  });

  it("gaveta vazia bloqueia sangria mas não bloqueia suprimento", () => {
    montar({ disponivel: 0 });
    preencher({ valor: "50", motivo: "reforço de troco" });
    expect(botao()).toBeDisabled();
    expect(pendencia().textContent).toContain("Não há dinheiro na gaveta");

    fireEvent.click(botoesTipo()[1]);
    expect(botao()).not.toBeDisabled();
  });
});

describe("MovimentoCaixaModal, autorização acima do limite", () => {
  it("sangria acima do limite pede só a senha, sem lista de gerentes, antes de liberar o botão", () => {
    montar({ limite: 200 });
    preencher({ valor: "300", motivo: "levado ao cofre" });

    expect(campoSenha()).toBeTruthy();
    expect(seletorGerente()).toBeNull();
    expect(aviso().textContent).toContain("Retirada acima de R$ 200,00 precisa da senha de um gerente ou admin");
    expect(botao()).toBeDisabled();
    expect(pendencia().textContent).toContain("Digite a senha de um gerente ou admin");
  });

  it("suprimento acima do limite não pede senha, pôr dinheiro na gaveta não é risco", () => {
    montar({ limite: 200 });
    preencher({ tipo: "suprimento", valor: "300", motivo: "reforço de troco" });

    expect(campoSenha()).toBeNull();
    expect(botao()).not.toBeDisabled();
  });

  it("gerente e admin logados também digitam a senha acima do limite (decisão do dono)", async () => {
    for (const role of ["gerente", "admin"]) {
      setAppMock({ currentUser: { id: 2, name: "Gil", username: "gil", role, permissions: {} } });
      const { onConfirm, unmount } = montar({ limite: 200 });
      preencher({ valor: "300", motivo: "levado ao cofre" });

      expect(campoSenha()).toBeTruthy();
      expect(botao()).toBeDisabled();
      fireEvent.change(campoSenha(), { target: { value: "minha-senha" } });
      await act(async () => { fireEvent.click(botao()); });

      expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ senha: "minha-senha" }));
      unmount();
    }
  });

  it("a senha vai para o banco junto do movimento, e não sai nome de gerente da janela", async () => {
    const { onConfirm } = montar({ limite: 200 });
    preencher({ valor: "300", motivo: "levado ao cofre" });
    fireEvent.change(campoSenha(), { target: { value: "certa" } });

    await act(async () => { fireEvent.click(botao()); });

    expect(onConfirm).toHaveBeenCalledWith({
      tipo: "sangria", valor: 300, motivo: "levado ao cofre", senha: "certa", disponivel: 500,
    });
  });

  it("senha errada fica no campo da senha, a janela continua aberta e dá para tentar de novo", async () => {
    const onConfirm = vi.fn(() => Promise.resolve({ error: { code: "senha_incorreta", message: SENHA_RECUSADA_NA_RETIRADA } }));
    const { onClose } = montar({ limite: 200, onConfirm });
    preencher({ valor: "300", motivo: "levado ao cofre" });
    fireEvent.change(campoSenha(), { target: { value: "errada" } });

    await act(async () => { fireEvent.click(botao()); });

    expect(onClose).not.toHaveBeenCalled();
    expect(erroDaSenha().textContent).toBe(SENHA_RECUSADA_NA_RETIRADA);
    expect(campoSenha().getAttribute("aria-invalid")).toBe("true");
    expect(campoValor()).toBeTruthy();
    // E o botão volta a aceitar clique: "tente de novo" precisa ser seguível.
    expect(botao()).not.toBeDisabled();
  });

  it("muitas tentativas também fica no campo da senha", async () => {
    const frase = "Muitas tentativas de senha. Aguarde um minuto e tente novamente.";
    const onConfirm = vi.fn(() => Promise.resolve({ error: { code: "senha_nao_verificada", message: frase } }));
    montar({ limite: 200, onConfirm });
    preencher({ valor: "300", motivo: "levado ao cofre" });
    fireEvent.change(campoSenha(), { target: { value: "certa" } });

    await act(async () => { fireEvent.click(botao()); });

    expect(erroDaSenha().textContent).toBe(frase);
  });

  it("o banco com limite menor (mudou em outro aparelho) abre o campo da senha com o limite dele", async () => {
    const onConfirm = vi.fn(() => Promise.resolve({ error: { code: "senha_necessaria", message: senhaNecessaria(150) }, limite: 150 }));
    montar({ limite: 200, onConfirm });
    preencher({ valor: "180", motivo: "levado ao cofre" });
    expect(campoSenha()).toBeNull();

    await act(async () => { fireEvent.click(botao()); });

    expect(campoSenha()).toBeTruthy();
    expect(aviso().textContent).toContain("R$ 150,00");
    expect(erroDaSenha().textContent).toBe(senhaNecessaria(150));
    expect(botao()).toBeDisabled();
  });

  it("limite mal configurado cai no padrão em vez de liberar sangria ilimitada", () => {
    montar({ limite: 0 });
    preencher({ valor: "250", motivo: "levado ao cofre" });

    // Sem o padrão, limite 0 faria `exigeAutorizacao` comparar contra zero de
    // um jeito ou outro — o risco é o lado que LIBERA. 250 > 200 pede senha.
    expect(campoSenha()).toBeTruthy();
  });
});

describe("MovimentoCaixaModal, gravação", () => {
  it("abaixo do limite registra direto, sem autorizador", async () => {
    const { onConfirm, onClose } = montar({ limite: 200 });
    preencher({ valor: "50.50", motivo: "  levado ao cofre  " });

    await act(async () => { fireEvent.click(botao()); });

    expect(onConfirm).toHaveBeenCalledWith({
      tipo: "sangria",
      valor: 50.5,
      motivo: "levado ao cofre",
      senha: null,
      disponivel: 500,
    });
    // Registrado, a tela vira o comprovante; o modal fecha no "Concluir".
    fireEvent.click(botaoConcluir());
    expect(onClose).toHaveBeenCalled();
  });

  it("erro na gravação mantém o modal aberto e diz o que aconteceu", async () => {
    const onConfirm = vi.fn(() => Promise.resolve({ error: { message: "Sem permissão para registrar." } }));
    const { onClose } = montar({ onConfirm });
    preencher({ valor: "50", motivo: "levado ao cofre" });

    await act(async () => { fireEvent.click(botao()); });

    expect(onClose).not.toHaveBeenCalled();
    expect(erro().textContent).toContain("Sem permissão");
    expect(erro().getAttribute("role")).toBe("alert");
    // Botão liberado: sem isso, o "tente novamente" não teria como ser feito.
    expect(botao()).not.toBeDisabled();
  });

  it("caixa fechado e sem internet têm frase própria, no aviso da janela, e ela continua aberta", async () => {
    for (const [code, message] of [["caixa_fechado", CAIXA_FECHADO], ["sem_conexao", MOVIMENTO_SEM_INTERNET]]) {
      const onConfirm = vi.fn(() => Promise.resolve({ error: { code, message } }));
      const { onClose, unmount } = montar({ onConfirm });
      preencher({ valor: "50", motivo: "levado ao cofre" });

      await act(async () => { fireEvent.click(botao()); });

      expect(erro().textContent).toBe(message);
      expect(onClose).not.toHaveBeenCalled();
      expect(botao()).not.toBeDisabled();
      unmount();
    }
  });

  it("o motivo tem o teto que o banco aceita", () => {
    montar();
    expect(campoMotivo().getAttribute("maxLength")).toBe("60");
  });

  it("clique duplo não registra a mesma sangria duas vezes", async () => {
    let liberar;
    const onConfirm = vi.fn(() => new Promise(resolve => { liberar = resolve; }));
    montar({ onConfirm });
    preencher({ valor: "50", motivo: "levado ao cofre" });

    fireEvent.click(botao());
    fireEvent.click(botao());

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(botao()).toBeDisabled();
    await act(async () => { liberar({ error: null }); });
  });

  it("trocar de tipo limpa o erro anterior, a tela não mistura duas tentativas", async () => {
    const onConfirm = vi.fn(() => Promise.resolve({ error: { message: "Falhou." } }));
    montar({ onConfirm });
    preencher({ valor: "50", motivo: "levado ao cofre" });
    await act(async () => { fireEvent.click(botao()); });
    expect(erro()).toBeTruthy();

    fireEvent.click(botoesTipo()[1]);
    expect(erro()).toBeNull();
  });

  it("registrado, a tela vira o comprovante com botão de imprimir — o papel que anexa à gaveta", async () => {
    montar({ limite: 200 });
    preencher({ valor: "50", motivo: "levado ao cofre" });

    await act(async () => { fireEvent.click(botao()); });

    // O formulário sai de cena; entra a confirmação + o comprovante.
    expect(campoValor()).toBeNull();
    expect([...document.querySelectorAll("button")].some(b => b.textContent.includes("Imprimir comprovante"))).toBe(true);
    expect(botaoConcluir()).toBeTruthy();
  });

  it("o sucesso e o comprovante mostram o que o banco gravou, com o gerente dono da senha", async () => {
    const movimento = {
      id: "m1", tipo: "sangria", valor: 300, motivo: "levado ao cofre", autor: "teste",
      autorizado_por: "Gil Gerente", created_at: "2026-12-18T12:00:00+00:00",
    };
    const onConfirm = vi.fn(() => Promise.resolve({ error: null, movimento }));
    montar({ limite: 200, onConfirm });
    preencher({ valor: "300", motivo: "levado ao cofre" });
    fireEvent.change(campoSenha(), { target: { value: "senha-do-gil" } });

    await act(async () => { fireEvent.click(botao()); });

    expect(document.body.textContent).toContain("Autorizada por Gil Gerente");
    const imprimir = [...document.querySelectorAll("button")].find(b => b.textContent.includes("Imprimir comprovante"));
    await act(async () => { fireEvent.click(imprimir); });
    expect(montarComprovanteMovimento).toHaveBeenCalledWith(expect.objectContaining({
      tipo: "sangria", valor: 300, motivo: "levado ao cofre", autorizadoPor: "Gil Gerente", disponivelDepois: 200,
    }));
  });
});

// TD047 (rodada 211): o limite vale para a soma das retiradas sem senha deste
// caixa aberto. A janela mostra quanto já saiu sem senha e pede a senha quando
// a soma com esta passa do limite; quando o banco acha mais (outro aparelho
// retirou), a recusa dele abre o campo da senha com o número dele.
describe("MovimentoCaixaModal, o limite vale para a soma das retiradas sem senha deste caixa (TD047)", () => {
  const jaRetirado = () => document.querySelector(".movimento-caixa__ja-retirado");
  const recusaDoBanco = (ja, limite = 200) => ({
    error: { code: "senha_necessaria", message: senhaNecessaria(limite, ja) }, limite, jaRetirado: ja,
  });

  it("mostra quanto já saiu sem senha neste caixa e o limite", () => {
    montar({ limite: 200, retiradoSemSenha: 150 });
    expect(jaRetirado().textContent).toBe("Já saíram R$ 150,00 sem senha neste caixa, o limite é R$ 200,00.");
  });

  it("sem retirada sem senha neste caixa, não mostra a linha", () => {
    montar({ limite: 200, retiradoSemSenha: 0 });
    expect(jaRetirado()).toBeNull();
  });

  it("no reforço de troco a linha some: ele não pede senha e não desconta da soma", () => {
    montar({ limite: 200, retiradoSemSenha: 150 });
    preencher({ tipo: "suprimento", valor: "300", motivo: "reforço de troco" });
    expect(jaRetirado()).toBeNull();
    expect(campoSenha()).toBeNull();
    expect(botao()).not.toBeDisabled();
  });

  it("o exemplo do dono: com 150 já retirados, a de 60 pede a senha e a de 30 passa sem senha", async () => {
    const { onConfirm } = montar({ limite: 200, retiradoSemSenha: 150 });
    preencher({ valor: "60", motivo: "levado ao cofre" });

    expect(campoSenha()).toBeTruthy();
    expect(aviso().textContent).toBe(senhaNecessaria(200, 150));
    // A frase do já retirado passa para dentro do quadro da senha, sem repetir.
    expect(jaRetirado()).toBeNull();
    expect(botao()).toBeDisabled();
    expect(pendencia().textContent).toContain("Digite a senha de um gerente ou admin");

    fireEvent.change(campoValor(), { target: { value: "30" } });
    expect(campoSenha()).toBeNull();
    expect(jaRetirado().textContent).toContain("R$ 150,00");
    await act(async () => { fireEvent.click(botao()); });
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ valor: 30, senha: null }));
  });

  it("a senha pedida pela soma vai para o banco junto do movimento", async () => {
    const { onConfirm } = montar({ limite: 200, retiradoSemSenha: 150 });
    preencher({ valor: "60", motivo: "levado ao cofre" });
    fireEvent.change(campoSenha(), { target: { value: "senha-do-gil" } });

    await act(async () => { fireEvent.click(botao()); });

    expect(onConfirm).toHaveBeenCalledWith({
      tipo: "sangria", valor: 60, motivo: "levado ao cofre", senha: "senha-do-gil", disponivel: 500,
    });
  });

  it("o banco achou mais retiradas sem senha (outro aparelho): abre o campo da senha com o já retirado dele", async () => {
    const onConfirm = vi.fn()
      .mockResolvedValueOnce(recusaDoBanco(150))
      .mockResolvedValueOnce({ error: null });
    const { onClose } = montar({ limite: 200, retiradoSemSenha: 0, onConfirm });
    preencher({ valor: "60", motivo: "levado ao cofre" });
    expect(campoSenha()).toBeNull();

    await act(async () => { fireEvent.click(botao()); });

    expect(onClose).not.toHaveBeenCalled();
    expect(campoSenha()).toBeTruthy();
    expect(aviso().textContent).toBe(senhaNecessaria(200, 150));
    // A frase aparece uma vez, no quadro da senha, e é anunciada como alerta.
    expect(aviso().getAttribute("role")).toBe("alert");
    expect(document.querySelectorAll(".movimento-caixa__autorizacao [role='alert']")).toHaveLength(1);
    expect(botao()).toBeDisabled();

    fireEvent.change(campoSenha(), { target: { value: "senha-do-gil" } });
    await act(async () => { fireEvent.click(botao()); });
    expect(onConfirm).toHaveBeenLastCalledWith(expect.objectContaining({ valor: 60, senha: "senha-do-gil" }));
  });

  it("o campo aberto pelo banco fica aberto mesmo que a conta da janela não pedisse", async () => {
    // 100 + 60 não passa de 200, mas o banco pediu: outra retirada entrou
    // entre a resposta e a conta. Na dúvida, vale o banco.
    const onConfirm = vi.fn(() => Promise.resolve(recusaDoBanco(100)));
    montar({ limite: 200, retiradoSemSenha: 0, onConfirm });
    preencher({ valor: "60", motivo: "levado ao cofre" });

    await act(async () => { fireEvent.click(botao()); });

    expect(campoSenha()).toBeTruthy();
    expect(botao()).toBeDisabled();
  });

  it("mudar o valor depois da recusa do banco refaz a conta com o já retirado dele", async () => {
    const onConfirm = vi.fn(() => Promise.resolve(recusaDoBanco(150)));
    montar({ limite: 200, retiradoSemSenha: 0, onConfirm });
    preencher({ valor: "60", motivo: "levado ao cofre" });
    await act(async () => { fireEvent.click(botao()); });
    expect(campoSenha()).toBeTruthy();

    fireEvent.change(campoValor(), { target: { value: "30" } });

    expect(campoSenha()).toBeNull();
    expect(jaRetirado().textContent).toBe("Já saíram R$ 150,00 sem senha neste caixa, o limite é R$ 200,00.");
    expect(botao()).not.toBeDisabled();
  });

  it("quando a recusa do banco abre o quadro da senha, o foco vai para o campo da senha (ajuste 1 da revisão)", async () => {
    const onConfirm = vi.fn(() => Promise.resolve(recusaDoBanco(150)));
    montar({ limite: 200, retiradoSemSenha: 0, onConfirm });
    preencher({ valor: "60", motivo: "levado ao cofre" });

    await act(async () => { fireEvent.click(botao()); });

    expect(campoSenha()).toBeTruthy();
    expect(document.activeElement).toBe(campoSenha());
  });

  it("o quadro aberto pela conta da janela não tira o foco de quem ainda está digitando o valor", () => {
    montar({ limite: 200, retiradoSemSenha: 150 });
    campoValor().focus();
    fireEvent.change(campoValor(), { target: { value: "60" } });

    expect(campoSenha()).toBeTruthy();
    expect(document.activeElement).toBe(campoValor());
  });

  it("senha errada depois do pedido do banco fica no campo da senha, com a frase da senha", async () => {
    const onConfirm = vi.fn()
      .mockResolvedValueOnce(recusaDoBanco(150))
      .mockResolvedValueOnce({ error: { code: "senha_incorreta", message: SENHA_RECUSADA_NA_RETIRADA } });
    montar({ limite: 200, retiradoSemSenha: 0, onConfirm });
    preencher({ valor: "60", motivo: "levado ao cofre" });
    await act(async () => { fireEvent.click(botao()); });
    fireEvent.change(campoSenha(), { target: { value: "errada" } });
    await act(async () => { fireEvent.click(botao()); });

    expect(document.querySelector(".movimento-caixa__autorizacao .movimento-caixa__erro").textContent).toBe(SENHA_RECUSADA_NA_RETIRADA);
    expect(campoSenha().getAttribute("aria-invalid")).toBe("true");
  });
});

// Rodada 330 (TD096): o valor era o campo de número do navegador, que com a
// interface em inglês descarta a vírgula ("8,50" virava 850). Agora é o campo de
// dinheiro único.
describe("MovimentoCaixaModal, o valor com vírgula (rodada 330)", () => {
  it("\"8,50\" digitado registra R$ 8,50", async () => {
    const { onConfirm } = montar();
    await userEvent.type(campoValor(), "8,50");
    fireEvent.change(campoMotivo(), { target: { value: "levado ao cofre" } });
    await act(async () => { fireEvent.click(botao()); });
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ tipo: "sangria", valor: 8.5 }));
  });

  it("texto que não é valor não registra e diz o porquê junto do campo", async () => {
    const { onConfirm } = montar();
    await userEvent.type(campoValor(), "8,5x");
    fireEvent.change(campoMotivo(), { target: { value: "levado ao cofre" } });
    expect(botao()).toBeDisabled();
    await act(async () => { fireEvent.click(botao()); });
    expect(onConfirm).not.toHaveBeenCalled();
    expect(campoValor().parentElement.parentElement.querySelector("[role='alert']"))
      .toHaveTextContent("Digite só números, com vírgula nos centavos. Exemplo: 8,50");
    expect(pendencia().textContent).toContain("Confira o valor digitado");
  });
});
