// @vitest-environment jsdom
//
// Run 5, leva 3 — a senha era VALIDADA crua e GRAVADA sanitizada.
//
// `sanitizeInput` remove < > " ' ` e apara as pontas. A tela media a força e
// conferia a confirmação na senha do campo, mas quem ia para o Supabase Auth
// era `sanitizeInput(senha, 100)`. Então:
//   • `Ab1<<<<` aparecia como "Forte", passava no mínimo e o Auth recebia
//     `Ab1` — três caracteres, abaixo do mínimo do próprio Auth;
//   • `<<<<<<` pontuava nível 2 ("Média") e o Auth recebia string VAZIA;
//   • em ambos os casos o insert em `users` já tinha ido, então sobrava um
//     funcionário cadastrado que nunca conseguia entrar no sistema.
// Agora sanitiza primeiro e valida o que vai ser gravado.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/context/AppContext", async () => {
  const { ganchosDoMock } = await import("@/test/mockApp");
  return { ...ganchosDoMock, AppProvider: ({ children }) => children };
});

const { mockSupabase } = vi.hoisted(() => ({ mockSupabase: { current: null } }));
vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  mockSupabase.current = createMockSupabase();
  return { supabase: mockSupabase.current };
});

const { authMock } = vi.hoisted(() => ({
  authMock: {
    criarAuthUsuario: null,
    atualizarSenhaAuth: null,
    deletarAuthUsuario: null,
  },
}));
vi.mock("@/features/sessao/dados/adminAuth", () => {
  authMock.criarAuthUsuario = vi.fn(() => Promise.resolve({ error: null }));
  authMock.atualizarSenhaAuth = vi.fn(() => Promise.resolve({ error: null }));
  authMock.deletarAuthUsuario = vi.fn(() => Promise.resolve({ error: null }));
  return authMock;
});

vi.mock("@/features/auditoria/dados/logger", () => ({ logAction: vi.fn() }));
vi.mock("@/features/jarvas/dados/jarvas", () => ({ emitirEvento: vi.fn() }));

import { setAppMock, renderWithProviders } from "@/test/mockApp";
import { UsuariosTab } from "./ConfiguracoesView";
import { montarMapaCargos } from "@/constants/roles";

const sz = { pad: 16, padSm: 8, fontSm: 12, fontBase: 14, fontLg: 18 };

let addUser;

/** Abre o formulário de novo usuário com nome e login já preenchidos. */
async function abrirNovo(user) {
  await user.click(screen.getByText("+ Novo Usuário"));
  await user.type(screen.getByPlaceholderText("Ex: João Silva"), "Maria Souza");
  await user.type(screen.getByPlaceholderText("Ex: joao"), "maria");
}

/** Digita a mesma coisa nos dois campos de senha do formulário. */
async function digitarSenha(user, senha, confirmacao = senha) {
  const campos = screen.getAllByPlaceholderText("••••••••");
  await user.type(campos[0], senha);
  await user.type(campos[1], confirmacao);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSupabase.current?.reset?.();
  addUser = vi.fn(() => Promise.resolve({ error: null }));
  setAppMock({
    users: [],
    currentUser: { id: 1, name: "Dona", username: "dona", role: "admin" },
    addUser,
  });
});

describe("UsuariosTab, senha validada é a senha gravada (Run 5, leva 3)", () => {
  it("senha que sanitiza para vazio é recusada e nenhum usuário é criado", async () => {
    const user = userEvent.setup();
    renderWithProviders(<UsuariosTab sz={sz} />);
    await abrirNovo(user);
    await digitarSenha(user, "<<<<<<");

    await user.click(screen.getByText("Criar Usuário"));

    await waitFor(() => expect(screen.getByText(/Informe uma senha inicial/)).toBeInTheDocument());
    expect(addUser).not.toHaveBeenCalled();
    expect(authMock.criarAuthUsuario).not.toHaveBeenCalled();
  });

  it("senha que sanitiza para 3 caracteres é recusada como fraca, mesmo parecendo forte crua", async () => {
    const user = userEvent.setup();
    renderWithProviders(<UsuariosTab sz={sz} />);
    await abrirNovo(user);
    await digitarSenha(user, "Ab1<<<<");

    await user.click(screen.getByText("Criar Usuário"));

    await waitFor(() => expect(screen.getByText("Use pelo menos 8 caracteres.")).toBeInTheDocument());
    expect(addUser).not.toHaveBeenCalled();
    expect(authMock.criarAuthUsuario).not.toHaveBeenCalled();
  });

  it("senha de 7 caracteres é recusada: o mínimo é 8 em todo lugar (Onda 6)", async () => {
    const user = userEvent.setup();
    renderWithProviders(<UsuariosTab sz={sz} />);
    await abrirNovo(user);
    await digitarSenha(user, "Abc1234");

    await user.click(screen.getByText("Criar Usuário"));

    await waitFor(() => expect(screen.getByText("Use pelo menos 8 caracteres.")).toBeInTheDocument());
    expect(addUser).not.toHaveBeenCalled();
  });

  it("senha só de espaços é recusada, o trim do sanitize a esvazia", async () => {
    const user = userEvent.setup();
    renderWithProviders(<UsuariosTab sz={sz} />);
    await abrirNovo(user);
    await digitarSenha(user, "        ");

    await user.click(screen.getByText("Criar Usuário"));

    await waitFor(() => expect(screen.getByText(/Informe uma senha inicial/)).toBeInTheDocument());
    expect(addUser).not.toHaveBeenCalled();
  });

  it("a força mostrada na tela é a da senha que vai ser gravada", async () => {
    const user = userEvent.setup();
    renderWithProviders(<UsuariosTab sz={sz} />);
    await abrirNovo(user);
    const campos = screen.getAllByPlaceholderText("••••••••");
    await user.type(campos[0], "Ab1<<<<");

    // `Ab1<<<<` cru pontuaria "Forte"; o que será gravado é `Ab1`.
    expect(screen.getByText("Muito fraca")).toBeInTheDocument();
    expect(screen.queryByText("Forte")).not.toBeInTheDocument();
    expect(screen.getByText(/não entram na senha/)).toBeInTheDocument();
  });

  it("senha boa passa e o Auth recebe exatamente a senha sanitizada", async () => {
    const user = userEvent.setup();
    renderWithProviders(<UsuariosTab sz={sz} />);
    await abrirNovo(user);
    await digitarSenha(user, "Abc12345");

    await user.click(screen.getByText("Criar Usuário"));

    await waitFor(() => expect(authMock.criarAuthUsuario).toHaveBeenCalled());
    expect(authMock.criarAuthUsuario).toHaveBeenCalledWith(
      expect.objectContaining({ username: "maria", password: "Abc12345" }),
    );
    expect(addUser).toHaveBeenCalledWith(expect.objectContaining({ username: "maria", active: true }));
  });

  it("duas senhas que só diferem nos caracteres removidos são a MESMA senha, não é divergência", async () => {
    const user = userEvent.setup();
    renderWithProviders(<UsuariosTab sz={sz} />);
    await abrirNovo(user);
    await digitarSenha(user, 'Abc12345"', "Abc12345");

    await user.click(screen.getByText("Criar Usuário"));

    await waitFor(() => expect(authMock.criarAuthUsuario).toHaveBeenCalled());
    expect(authMock.criarAuthUsuario).toHaveBeenCalledWith(
      expect.objectContaining({ password: "Abc12345" }),
    );
    expect(screen.queryByText(/não coincidem/)).not.toBeInTheDocument();
  });

  it("senhas de verdade diferentes continuam sendo recusadas", async () => {
    const user = userEvent.setup();
    renderWithProviders(<UsuariosTab sz={sz} />);
    await abrirNovo(user);
    await digitarSenha(user, "Abc12345", "Abc99999");

    await user.click(screen.getByText("Criar Usuário"));

    await waitFor(() => expect(screen.getByText(/não coincidem/)).toBeInTheDocument());
    expect(addUser).not.toHaveBeenCalled();
  });
});

describe("UsuariosTab, troca de senha na edição (Run 5, leva 3)", () => {
  const funcionario = {
    id: 9, name: "Maria Souza", username: "maria", role: "caixa",
    auth_id: "auth-9", active: true, permissoesOverride: null,
  };

  async function abrirEdicao(user) {
    setAppMock({
      users: [funcionario],
      currentUser: { id: 1, name: "Dona", username: "dona", role: "admin" },
      addUser,
      updateUser: vi.fn(() => Promise.resolve({ error: null })),
    });
    renderWithProviders(<UsuariosTab sz={sz} />);
    await user.click(screen.getByRole("button", { name: "Editar" }));
    await screen.findByText("Editar Usuário");
  }

  it("nova senha que sanitiza para 3 caracteres não é enviada ao Auth", async () => {
    const user = userEvent.setup();
    await abrirEdicao(user);
    await digitarSenha(user, "Ab1<<<<");

    await user.click(screen.getByText("Salvar Alterações"));

    await waitFor(() => expect(screen.getByText("Use pelo menos 8 caracteres.")).toBeInTheDocument());
    expect(authMock.atualizarSenhaAuth).not.toHaveBeenCalled();
  });

  it("troca para senha de 7 caracteres não chega ao Auth (Onda 6)", async () => {
    const user = userEvent.setup();
    await abrirEdicao(user);
    await digitarSenha(user, "Abc1234");

    await user.click(screen.getByText("Salvar Alterações"));

    await waitFor(() => expect(screen.getByText("Use pelo menos 8 caracteres.")).toBeInTheDocument());
    expect(authMock.atualizarSenhaAuth).not.toHaveBeenCalled();
  });

  it("confirmação que só difere nos caracteres removidos não é tratada como divergência", async () => {
    const user = userEvent.setup();
    await abrirEdicao(user);
    await digitarSenha(user, 'Abc12345"', "Abc12345");

    await user.click(screen.getByText("Salvar Alterações"));

    await waitFor(() => expect(authMock.atualizarSenhaAuth).toHaveBeenCalledWith("auth-9", "Abc12345"));
    expect(screen.queryByText(/não coincidem/)).not.toBeInTheDocument();
  });

  it("nova senha válida chega ao Auth já sanitizada", async () => {
    const user = userEvent.setup();
    await abrirEdicao(user);
    await digitarSenha(user, 'Abc12345"');

    await user.click(screen.getByText("Salvar Alterações"));

    await waitFor(() => expect(authMock.atualizarSenhaAuth).toHaveBeenCalled());
    expect(authMock.atualizarSenhaAuth).toHaveBeenCalledWith("auth-9", "Abc12345");
  });
});

/**
 * Exclusão de funcionário (Run 5, leva 9).
 *
 * `confirmarDelete` jogava os DOIS retornos no lixo e não tinha `try/finally`.
 * Três estragos que apareciam no dia a dia:
 *
 *   1. Gerente clicando em excluir: a RLS de `users` só deixa admin remover, e o
 *      botão aparece para gerente também. O `removeUser` voltava
 *      `no_rows_deleted`, ninguém olhava, o modal fechava — e o funcionário
 *      continuava na lista, como se a exclusão não tivesse sido clicada.
 *   2. Admin excluindo com a Edge Function fora do ar: a linha de `users` já
 *      tinha ido, o acesso no Auth ficava órfão, e ninguém era avisado. Esse
 *      mesmo funcionário não pode ser recadastrado depois — o Auth recusa o
 *      login já existente — e o motivo ficava invisível.
 *   3. Qualquer rejeição no meio travava o botão em "Excluindo..." para sempre,
 *      com a linha já apagada.
 */
describe("UsuariosTab, exclusão de funcionário (Run 5, leva 9)", () => {
  const FUNCIONARIO = {
    id: 9, name: "Maria Souza", username: "maria", role: "caixa",
    auth_id: "auth-9", active: true, permissoesOverride: null,
  };

  /** Monta a lista com um funcionário e abre o modal de exclusão dele. */
  async function abrirExclusao(user, { removeUser, funcionario = FUNCIONARIO }) {
    setAppMock({
      users: [funcionario],
      currentUser: { id: 1, name: "Dona", username: "dona", role: "admin" },
      addUser,
      removeUser,
    });
    renderWithProviders(<UsuariosTab sz={sz} />);
    await user.click(screen.getByRole("button", { name: "Excluir" }));
    await screen.findByText("Excluir usuário?");
  }

  const confirmar = (user) => user.click(screen.getByText("Sim, excluir"));
  const aviso = () => screen.getByRole("alert");

  // Rodada 1.2 da revisão (X-05): o acesso sai PRIMEIRO, com o cadastro ainda
  // existindo, porque a função confere o estabelecimento pelo cadastro. Antes
  // o cadastro saía primeiro, a função não achava mais nada e sobrava um
  // acesso vivo sem dono.
  it("acesso que não pôde ser apagado avisa e não tira ninguém da lista", async () => {
    const user = userEvent.setup();
    authMock.deletarAuthUsuario.mockResolvedValueOnce({ error: "Acesso restrito a administradores." });
    const removeUser = vi.fn(() => Promise.resolve({ error: null }));
    await abrirExclusao(user, { removeUser });

    await confirmar(user);

    await waitFor(() => expect(aviso()).toHaveTextContent("Não foi possível excluir: Acesso restrito a administradores."));
    expect(removeUser).not.toHaveBeenCalled();
    expect(screen.getByText("Maria Souza")).toBeInTheDocument();
  });

  it("acesso apagado e cadastro que não saiu viram aviso escrito, não silêncio", async () => {
    const user = userEvent.setup();
    const removeUser = vi.fn(() => Promise.resolve({
      error: { code: "no_rows_deleted", message: "Nenhuma linha removida." },
    }));
    await abrirExclusao(user, { removeUser });

    await confirmar(user);

    await waitFor(() => expect(aviso()).toHaveTextContent("O acesso de Maria Souza ao sistema foi removido, mas o cadastro ficou na lista"));
    expect(authMock.deletarAuthUsuario).toHaveBeenCalledWith("auth-9");
  });

  it("falha inesperada avisa e solta o botão em vez de travar em 'Excluindo...'", async () => {
    const user = userEvent.setup();
    const removeUser = vi.fn(() => Promise.reject(new Error("rede caiu")));
    await abrirExclusao(user, { removeUser });

    await confirmar(user);

    await waitFor(() => expect(aviso()).toHaveTextContent(
      "Não foi possível concluir a exclusão: rede caiu.",
    ));
    // Sem o try/finally o botão ficava preso em "Excluindo..." para sempre.
    expect(screen.queryByText("Excluindo...")).not.toBeInTheDocument();
    expect(screen.queryByText("Excluir usuário?")).not.toBeInTheDocument();
  });

  it("exclusão que dá certo apaga o acesso no Auth e não mostra aviso nenhum", async () => {
    const user = userEvent.setup();
    const removeUser = vi.fn(() => Promise.resolve({ error: null }));
    await abrirExclusao(user, { removeUser });

    await confirmar(user);

    await waitFor(() => expect(removeUser).toHaveBeenCalledWith(9));
    expect(authMock.deletarAuthUsuario).toHaveBeenCalledWith("auth-9");
    expect(authMock.deletarAuthUsuario.mock.invocationCallOrder[0]).toBeLessThan(removeUser.mock.invocationCallOrder[0]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText("Excluir usuário?")).not.toBeInTheDocument();
  });

  it("funcionário antigo sem acesso no Auth é excluído sem chamar a Edge Function", async () => {
    const user = userEvent.setup();
    const removeUser = vi.fn(() => Promise.resolve({ error: null }));
    await abrirExclusao(user, {
      removeUser,
      funcionario: { ...FUNCIONARIO, auth_id: null },
    });

    await confirmar(user);

    await waitFor(() => expect(removeUser).toHaveBeenCalledWith(9));
    expect(authMock.deletarAuthUsuario).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

/**
 * O próprio cargo (ajuste da revisão da rodada 230).
 *
 * Desde a migration 20270304, quem deixa de ser administrador não volta
 * sozinho: a segunda gravação já é recusada pelo banco. O único administrador
 * que tocava no cargo errado e salvava deixava o estabelecimento sem ninguém
 * que mexesse em usuários.
 */
describe("UsuariosTab, mudar o próprio cargo (rodada 230)", () => {
  const DONA = { id: 1, name: "Dona", username: "dona", role: "admin", auth_id: "auth-1", active: true, permissoesOverride: null };
  const BETO = { id: 2, name: "Beto Lima", username: "beto", role: "admin", auth_id: "auth-2", active: true, permissoesOverride: null };
  const MARIA = { id: 9, name: "Maria Souza", username: "maria", role: "caixa", auth_id: "auth-9", active: true, permissoesOverride: null };
  const UNICO = "Você é o único administrador. Torne outra pessoa administradora antes de mudar o seu cargo.";
  const SO_OUTRO = /Só outro administrador pode devolver/;

  let updateUser;
  const app = (users, currentUser = DONA) => setAppMock({ users, currentUser, addUser, updateUser });
  const linha = (pessoa) => screen.getByText(`@${pessoa.username}`).closest("tr");
  const cargo = (nome) => screen.getByRole("button", { name: nome });

  async function editar(user, pessoa, users, currentUser) {
    updateUser = vi.fn(() => Promise.resolve({ error: null }));
    app(users, currentUser);
    const tela = renderWithProviders(<UsuariosTab sz={sz} />);
    await user.click(within(linha(pessoa)).getByRole("button", { name: "Editar" }));
    await screen.findByText("Editar Usuário");
    return tela;
  }
  const salvar = (user) => user.click(screen.getByText("Salvar Alterações"));

  it("o único administrador não consegue escolher outro cargo para si, e a tela diz por quê", async () => {
    const user = userEvent.setup();
    await editar(user, DONA, [DONA, MARIA]);
    expect(screen.getByText(UNICO)).toBeInTheDocument();
    for (const nome of ["Gerente", "Caixa", "Garçom"]) {
      expect(cargo(nome)).toBeDisabled();
      expect(cargo(nome)).toHaveAccessibleDescription(UNICO);
    }
    expect(cargo("Administrador")).toBeEnabled();

    // O resto do próprio cadastro continua podendo mudar.
    await user.click(cargo("Gerente"));
    await user.type(screen.getByPlaceholderText("Ex: João Silva"), " Lima");
    await salvar(user);
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1));
    expect(updateUser).toHaveBeenCalledWith(1, expect.objectContaining({ name: "Dona Lima", role: "admin" }));
  });

  it("com outro administrador, mudar o próprio cargo pede confirmação, e cancelar não grava nada", async () => {
    const user = userEvent.setup();
    await editar(user, DONA, [DONA, BETO]);
    expect(screen.queryByText(UNICO)).toBeNull();
    await user.click(cargo("Gerente"));
    await salvar(user);
    expect(await screen.findByText("Mudar o seu cargo?")).toBeInTheDocument();
    expect(screen.getByText(SO_OUTRO)).toHaveTextContent("O seu cargo passa de Administrador para Gerente. Só outro administrador pode devolver.");
    expect(updateUser).not.toHaveBeenCalled();

    const confirmacao = screen.getByText("Mudar o seu cargo?").parentElement;
    await user.click(within(confirmacao).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByText("Mudar o seu cargo?")).toBeNull();
    expect(updateUser).not.toHaveBeenCalled();
    // O cadastro continua aberto, do jeito que estava.
    expect(screen.getByText("Editar Usuário")).toBeInTheDocument();

    await salvar(user);
    await user.click(await screen.findByRole("button", { name: "Sim, mudar meu cargo" }));
    await waitFor(() => expect(updateUser).toHaveBeenCalledWith(1, expect.objectContaining({ role: "gerente" })));
    expect(updateUser).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Editar Usuário")).toBeNull();
  });

  it("sem mudar o cargo, salvar o próprio cadastro não pergunta nada", async () => {
    const user = userEvent.setup();
    await editar(user, DONA, [DONA, BETO]);
    await salvar(user);
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("Mudar o seu cargo?")).toBeNull();
  });

  it("mudar o cargo de outra pessoa continua direto, mesmo sendo o único administrador", async () => {
    const user = userEvent.setup();
    await editar(user, MARIA, [DONA, MARIA]);
    expect(screen.queryByText(UNICO)).toBeNull();
    await user.click(cargo("Administrador"));
    await salvar(user);
    await waitFor(() => expect(updateUser).toHaveBeenCalledWith(9, expect.objectContaining({ role: "admin" })));
    expect(screen.queryByText("Mudar o seu cargo?")).toBeNull();
  });

  it("cadastrar alguém novo não muda, mesmo sendo o único administrador", async () => {
    const user = userEvent.setup();
    app([DONA]);
    renderWithProviders(<UsuariosTab sz={sz} />);
    await user.click(screen.getByText("+ Novo Usuário"));
    expect(cargo("Gerente")).toBeEnabled();
    expect(screen.queryByText(UNICO)).toBeNull();
  });

  it("o outro administrador que não tem conta para entrar não conta, e a tela diz o que fazer", async () => {
    const user = userEvent.setup();
    await editar(user, DONA, [DONA, { ...BETO, auth_id: null }]);
    expect(cargo("Gerente")).toBeDisabled();
    expect(screen.getByText(/Nenhum outro administrador consegue entrar no sistema ainda/)).toHaveTextContent(/recarregue a tela/);
  });

  it("o outro administrador saiu da lista com o cadastro aberto: não grava o cargo que já estava escolhido", async () => {
    const user = userEvent.setup();
    const { rerender } = await editar(user, DONA, [DONA, BETO]);
    await user.click(cargo("Gerente"));
    app([DONA]);
    rerender(<MemoryRouter><UsuariosTab sz={sz} /></MemoryRouter>);
    await salvar(user);
    expect(screen.getAllByText(UNICO).length).toBeGreaterThan(0);
    expect(screen.queryByText("Mudar o seu cargo?")).toBeNull();
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("ninguém exclui a si mesmo: a própria linha não tem Excluir", () => {
    app([DONA, BETO]);
    renderWithProviders(<UsuariosTab sz={sz} />);
    expect(within(linha(DONA)).queryByRole("button", { name: "Excluir" })).toBeNull();
    expect(within(linha(BETO)).getByRole("button", { name: "Excluir" })).toBeInTheDocument();
  });
});

// Rodada 280 (TD068, item 1): criar, editar e excluir usuário passam pela função
// manage-user e pela tabela users, e os dois só aceitam o administrador ativo
// (PAPEIS_ADMIN e 20270304). O gerente com Configurações via os três botões, e o
// guia de cargos dizia que ele "Gerencia usuários". A tela segue o servidor.
describe("UsuariosTab, só o administrador cria, edita e exclui usuários (rodada 280)", () => {
  const GERENTE = { id: 7, name: "Gil Gerente", username: "gil", role: "gerente", active: true, auth_id: "auth-gil" };
  const CAIXA = { id: 8, name: "Carla Caixa", username: "carla", role: "caixa", active: true, auth_id: "auth-carla" };

  it("o gerente não vê Novo Usuário, Editar nem Excluir, e a tela diz que é do administrador", () => {
    setAppMock({ users: [GERENTE, CAIXA], currentUser: GERENTE, addUser });
    renderWithProviders(<UsuariosTab sz={sz} />);
    expect(screen.queryByText("+ Novo Usuário")).toBeNull();
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Excluir" })).toBeNull();
    expect(screen.getByText("Só o administrador cria, edita e exclui usuários.")).toBeInTheDocument();
  });

  it("o guia de cargos não promete ao gerente que ele cuida dos usuários", () => {
    setAppMock({ users: [GERENTE], currentUser: GERENTE, addUser });
    renderWithProviders(<UsuariosTab sz={sz} />);
    expect(screen.queryByText(/Gerencia usuários/)).toBeNull();
  });

  it("o administrador continua com os três botões, e sem a frase", () => {
    setAppMock({ users: [{ id: 1, name: "Dona", username: "dona", role: "admin", active: true }, CAIXA], currentUser: { id: 1, name: "Dona", username: "dona", role: "admin" }, addUser });
    renderWithProviders(<UsuariosTab sz={sz} />);
    expect(screen.getByText("+ Novo Usuário")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Editar" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Excluir" })).toHaveLength(1);
    expect(screen.queryByText("Só o administrador cria, edita e exclui usuários.")).toBeNull();
  });
});

// Rodada 297 (g1): o único administrador desmarcava Configurações no próprio
// cadastro, salvava sem aviso e perdia a tela de Usuários. Só uma correção no
// banco devolvia o acesso. Na matriz por cargo a coluna do administrador já era
// travada; o quadro "Acesso deste funcionário" passa a ser também.
describe("UsuariosTab, o administrador não tira de si as Configurações (rodada 297)", () => {
  const DONA = { id: 1, name: "Dona", username: "dona", role: "admin", auth_id: "auth-1", active: true, permissoesOverride: null };
  const MARIA = { id: 9, name: "Maria Souza", username: "maria", role: "gerente", auth_id: "auth-9", active: true, permissoesOverride: null };
  const FIXA = "O administrador sempre acessa Configurações, porque é por lá que ele cuida da equipe.";
  let updateUser;

  async function editar(user, pessoa, users = [DONA, MARIA]) {
    updateUser = vi.fn(() => Promise.resolve({ error: null }));
    // A matriz lida (o padrão de fábrica de todos os cargos): sem ela, o quadro
    // inteiro fica travado (segunda volta do ajuste da revisão, abaixo).
    setAppMock({ users, currentUser: DONA, addUser, updateUser, rolePermissions: montarMapaCargos([]) });
    renderWithProviders(<UsuariosTab sz={sz} />);
    const linha = screen.getByText(`@${pessoa.username}`).closest("tr");
    await user.click(within(linha).getByRole("button", { name: "Editar" }));
    await screen.findByText("Editar Usuário");
  }
  const acesso = (nome) => within(screen.getByText("Acesso deste funcionário").closest(".perm-override")).getByRole("button", { name: new RegExp(nome) });

  it("no próprio cadastro, Configurações fica ligada e travada, com o motivo", async () => {
    const user = userEvent.setup();
    await editar(user, DONA);
    expect(acesso("Configurações")).toBeDisabled();
    expect(acesso("Configurações")).toHaveAttribute("aria-pressed", "true");
    expect(acesso("Configurações")).toHaveAccessibleDescription(FIXA);
    // Os outros acessos continuam ajustáveis.
    expect(acesso("Financeiro")).toBeEnabled();

    await user.click(acesso("Configurações"));
    await user.click(screen.getByText("Salvar Alterações"));
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1));
    expect(updateUser.mock.calls[0][1].permissions).toBeNull();
  });

  it("quem tem Configurações desligada gravada com cargo de administrador volta a seguir o cargo ao salvar", async () => {
    const user = userEvent.setup();
    const travada = { ...DONA, permissoesOverride: { configuracoes: false } };
    await editar(user, travada, [travada, MARIA]);
    expect(acesso("Configurações")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/Segue o cargo Administrador/)).toBeInTheDocument();

    await user.click(screen.getByText("Salvar Alterações"));
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1));
    expect(updateUser.mock.calls[0][1].permissions).toBeNull();
  });

  it("promover alguém a administrador trava Configurações também no cadastro dele", async () => {
    const user = userEvent.setup();
    await editar(user, MARIA);
    expect(acesso("Configurações")).toBeEnabled();
    expect(screen.queryByText(FIXA)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Administrador" }));
    expect(acesso("Configurações")).toBeDisabled();
    expect(acesso("Configurações")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(FIXA)).toBeInTheDocument();
  });

  it("para o gerente, Configurações continua sendo uma exceção possível", async () => {
    const user = userEvent.setup();
    await editar(user, MARIA);
    await user.click(acesso("Configurações"));
    await user.click(screen.getByText("Salvar Alterações"));
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1));
    expect(updateUser.mock.calls[0][1].permissions).toEqual({ configuracoes: true });
  });
});

// Rodada 297 (g15 e g16): o login do primeiro administrador nasce com ponto ou
// hífen (Console e cadastro pelo site), e a edição recusava qualquer mudança
// nesse cadastro ("Usuário: apenas letras, números e _"). E trocar o login na
// edição mudava só users.username: o e-mail do Auth seguia o antigo, e o login
// novo não entrava. Decisão desta rodada: o login não muda depois de criado.
describe("UsuariosTab, o login com ponto ou hífen e o login que não muda (rodada 297)", () => {
  const DONA = { id: 1, name: "Dona", username: "admin.loja", role: "admin", auth_id: "auth-1", active: true, permissoesOverride: null };
  const GIL = { id: 7, name: "Gil Gerente", username: "gerente-usuarios", role: "gerente", auth_id: "auth-gil", active: true, permissoesOverride: null };
  const FIXO = "O login não muda depois de criado. Para outro login, crie outro usuário.";
  let updateUser;

  async function editar(user, pessoa) {
    updateUser = vi.fn(() => Promise.resolve({ error: null }));
    setAppMock({ users: [DONA, GIL], currentUser: DONA, addUser, updateUser });
    renderWithProviders(<UsuariosTab sz={sz} />);
    const linha = screen.getByText(`@${pessoa.username}`).closest("tr");
    await user.click(within(linha).getByRole("button", { name: "Editar" }));
    await screen.findByText("Editar Usuário");
  }
  const salvar = (user) => user.click(screen.getByText("Salvar Alterações"));

  it("editar o nome e o cargo de quem tem hífen no login grava, sem mexer no login", async () => {
    const user = userEvent.setup();
    await editar(user, GIL);
    await user.type(screen.getByPlaceholderText("Ex: João Silva"), " Silva");
    await user.click(screen.getByRole("button", { name: "Caixa" }));
    await salvar(user);

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1));
    expect(updateUser).toHaveBeenCalledWith(7, expect.objectContaining({ name: "Gil Gerente Silva", role: "caixa" }));
    expect(updateUser.mock.calls[0][1]).not.toHaveProperty("username");
    expect(screen.queryByText(/apenas letras/)).toBeNull();
  });

  it("o administrador com ponto no login troca a própria senha e os acessos", async () => {
    const user = userEvent.setup();
    await editar(user, DONA);
    await digitarSenha(user, "Abc12345");
    await salvar(user);

    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1));
    expect(authMock.atualizarSenhaAuth).toHaveBeenCalledWith("auth-1", "Abc12345");
  });

  it("na edição, o login fica só de leitura e a tela diz por quê", async () => {
    const user = userEvent.setup();
    await editar(user, GIL);
    const campo = screen.getByDisplayValue("gerente-usuarios");
    expect(campo).toHaveAttribute("readonly");
    expect(campo).toHaveAccessibleDescription(FIXO);
    expect(screen.queryByText(/Letras sem acento/)).toBeNull();

    await user.type(campo, "novo");
    expect(campo).toHaveValue("gerente-usuarios");
    await salvar(user);
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1));
    expect(updateUser.mock.calls[0][1]).not.toHaveProperty("username");
  });

  it("o cadastro novo aceita ponto e hífen, como o Console e o cadastro pelo site", async () => {
    const user = userEvent.setup();
    setAppMock({ users: [DONA], currentUser: DONA, addUser });
    renderWithProviders(<UsuariosTab sz={sz} />);
    await user.click(screen.getByText("+ Novo Usuário"));
    await user.type(screen.getByPlaceholderText("Ex: João Silva"), "Maria Souza");
    await user.type(screen.getByPlaceholderText("Ex: joao"), "maria.souza-2");
    await digitarSenha(user, "Abc12345");
    expect(screen.getByText("Letras sem acento, números, ponto, hífen e _ (sem espaços)")).toBeInTheDocument();

    await user.click(screen.getByText("Criar Usuário"));

    await waitFor(() => expect(authMock.criarAuthUsuario).toHaveBeenCalled());
    expect(addUser).toHaveBeenCalledWith(expect.objectContaining({ username: "maria.souza-2" }));
    expect(authMock.criarAuthUsuario).toHaveBeenCalledWith(expect.objectContaining({ username: "maria.souza-2" }));
  });

  it.each([["espaço", "maria souza"], ["acento", "joão"]])("o cadastro novo continua recusando %s, que o servidor recusaria", async (_motivo, login) => {
    const user = userEvent.setup();
    setAppMock({ users: [DONA], currentUser: DONA, addUser });
    renderWithProviders(<UsuariosTab sz={sz} />);
    await user.click(screen.getByText("+ Novo Usuário"));
    await user.type(screen.getByPlaceholderText("Ex: João Silva"), "Maria Souza");
    await user.type(screen.getByPlaceholderText("Ex: joao"), login);
    await digitarSenha(user, "Abc12345");
    await user.click(screen.getByText("Criar Usuário"));
    expect(await screen.findByText("Usuário: use só letras sem acento, números, ponto, hífen e _ (sem espaços).")).toBeInTheDocument();
    expect(addUser).not.toHaveBeenCalled();
  });

  it("o cadastro novo continua recusando o login que já existe", async () => {
    const user = userEvent.setup();
    setAppMock({ users: [DONA, GIL], currentUser: DONA, addUser });
    renderWithProviders(<UsuariosTab sz={sz} />);
    await user.click(screen.getByText("+ Novo Usuário"));
    await user.type(screen.getByPlaceholderText("Ex: João Silva"), "Outro Gil");
    await user.type(screen.getByPlaceholderText("Ex: joao"), "gerente-usuarios");
    await digitarSenha(user, "Abc12345");
    await user.click(screen.getByText("Criar Usuário"));
    expect(await screen.findByText("Esse nome de usuário já está em uso.")).toBeInTheDocument();
    expect(addUser).not.toHaveBeenCalled();
  });
});

// Rodada 335 (TD092): o login delivery é reservado para os pedidos do delivery
// (a comanda do cardápio online é gravada com o autor "delivery"). A tela recusa
// antes de gravar, com a mesma frase do banco e da função manage-user.
describe("UsuariosTab, o login delivery é reservado (rodada 335)", () => {
  const DONA = { id: 1, name: "Dona", username: "dona", role: "admin", auth_id: "auth-1", active: true, permissoesOverride: null };
  const RESERVADO = "O usuário delivery é reservado para os pedidos do delivery. Escolha outro nome de usuário.";

  async function criar(user, login) {
    setAppMock({ users: [DONA], currentUser: DONA, addUser });
    renderWithProviders(<UsuariosTab sz={sz} />);
    await user.click(screen.getByText("+ Novo Usuário"));
    await user.type(screen.getByPlaceholderText("Ex: João Silva"), "Entregas");
    await user.type(screen.getByPlaceholderText("Ex: joao"), login);
    await digitarSenha(user, "Abc12345");
    await user.click(screen.getByText("Criar Usuário"));
  }

  it.each(["delivery", "Delivery", "DELIVERY", " delivery "])("o cadastro novo com o login %j é recusado antes de gravar, com a frase que diz o que fazer", async (login) => {
    const user = userEvent.setup();
    await criar(user, login);
    expect(await screen.findByText(RESERVADO)).toBeInTheDocument();
    expect(addUser).not.toHaveBeenCalled();
    expect(authMock.criarAuthUsuario).not.toHaveBeenCalled();
  });

  it("um login parecido, como deliveryman ou entregas, continua sendo criado", async () => {
    const user = userEvent.setup();
    await criar(user, "deliveryman");
    await waitFor(() => expect(authMock.criarAuthUsuario).toHaveBeenCalled());
    expect(addUser).toHaveBeenCalledWith(expect.objectContaining({ username: "deliveryman" }));
    expect(screen.queryByText(RESERVADO)).toBeNull();
  });

  it("quem já tem o login delivery continua sendo editado, sem a recusa", async () => {
    const user = userEvent.setup();
    const DICO = { id: 5, name: "Dico", username: "delivery", role: "garcom", auth_id: "auth-dico", active: true, permissoesOverride: null };
    const updateUser = vi.fn(() => Promise.resolve({ error: null }));
    setAppMock({ users: [DONA, DICO], currentUser: DONA, addUser, updateUser });
    renderWithProviders(<UsuariosTab sz={sz} />);
    const linha = screen.getByText("@delivery").closest("tr");
    await user.click(within(linha).getByRole("button", { name: "Editar" }));
    await screen.findByText("Editar Usuário");
    await user.type(screen.getByPlaceholderText("Ex: João Silva"), " Silva");
    await user.click(screen.getByText("Salvar Alterações"));
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1));
    expect(updateUser).toHaveBeenCalledWith(5, expect.objectContaining({ name: "Dico Silva" }));
    expect(screen.queryByText(RESERVADO)).toBeNull();
  });
});

// Rodada 297 (g21): a função manage-user confere o cadastro de quem pede. Se ela
// recusa por permissão, quem está logado pode ter perdido o cargo de
// administrador em outro aparelho, e a tela pede à sessão que releia o cadastro.
describe("UsuariosTab, a recusa da função do servidor relê o cadastro de quem está logado (rodada 297)", () => {
  const DONA = { id: 1, name: "Dona", username: "dona", role: "admin", auth_id: "auth-1", active: true, permissoesOverride: null };
  const MARIA = { id: 9, name: "Maria Souza", username: "maria", role: "caixa", auth_id: "auth-9", active: true, permissoesOverride: null };

  async function excluirMaria(user, resposta) {
    const conferirMeuCadastro = vi.fn();
    authMock.deletarAuthUsuario.mockResolvedValueOnce(resposta);
    setAppMock({ users: [DONA, MARIA], currentUser: DONA, addUser, removeUser: vi.fn(), conferirMeuCadastro });
    renderWithProviders(<UsuariosTab sz={sz} />);
    await user.click(screen.getByRole("button", { name: "Excluir" }));
    await user.click(await screen.findByText("Sim, excluir"));
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    return conferirMeuCadastro;
  }

  it("a exclusão recusada com 403 pede a releitura", async () => {
    const user = userEvent.setup();
    const conferir = await excluirMaria(user, { error: "Acesso restrito a administradores.", status: 403 });
    expect(conferir).toHaveBeenCalledTimes(1);
  });

  it("a troca de senha recusada com 403 pede a releitura", async () => {
    const user = userEvent.setup();
    const conferirMeuCadastro = vi.fn();
    authMock.atualizarSenhaAuth.mockResolvedValueOnce({ error: "Acesso restrito a administradores.", status: 403 });
    setAppMock({ users: [DONA, MARIA], currentUser: DONA, addUser, updateUser: vi.fn(), conferirMeuCadastro });
    renderWithProviders(<UsuariosTab sz={sz} />);
    const linha = screen.getByText("@maria").closest("tr");
    await user.click(within(linha).getByRole("button", { name: "Editar" }));
    await digitarSenha(user, "Abc12345");
    await user.click(screen.getByText("Salvar Alterações"));
    await waitFor(() => expect(screen.getByText(/Falha ao atualizar senha/)).toBeInTheDocument());
    expect(conferirMeuCadastro).toHaveBeenCalledTimes(1);
  });

  it("a falha que não é de permissão (servidor fora) não pede releitura", async () => {
    const user = userEvent.setup();
    const conferir = await excluirMaria(user, { error: "Erro na Edge Function (HTTP 502).", status: 502 });
    expect(conferir).not.toHaveBeenCalled();
  });
});

// Ajuste da revisão da rodada 297: quando a matriz "Permissões por cargo" não pôde
// ser lida, a tela mostrava o padrão de fábrica como se fosse a matriz, e marcar
// uma célula gravava o cargo inteiro a partir dele: o que o estabelecimento tinha
// configurado nas outras células daquele cargo sumia, sem aviso.
describe("UsuariosTab, a matriz por cargo que não foi lida não se edita (rodada 297)", () => {
  const DONA = { id: 1, name: "Dona", username: "dona", role: "admin", auth_id: "auth-1", active: true, permissoesOverride: null };
  const NAO_LIDA = "Não conseguimos ler as permissões dos cargos deste estabelecimento. Para não apagar o que já está salvo, elas ficam travadas até a leitura dar certo. Recarregue a página para tentar de novo.";
  const celulasDaMatriz = () => within(document.querySelector(".perm-matriz")).getAllByRole("button");
  // As colunas da matriz: garçom, caixa, gerente e administrador.
  const celula = (permissao, cargo) => {
    const linha = within(document.querySelector(".perm-matriz")).getByText(permissao).closest("tr");
    // Pela coluna, e não pelo botão: nem todo cargo tem quadrinho em toda linha.
    const coluna = linha.querySelectorAll("td")[1 + ["garcom", "caixa", "gerente", "admin"].indexOf(cargo)];
    return within(coluna).getByRole("button");
  };

  it("sem a matriz lida, as células ficam travadas e a tela diz por quê", async () => {
    const user = userEvent.setup();
    const salvarPermissoesCargo = vi.fn(() => Promise.resolve({ error: null }));
    setAppMock({ users: [DONA], currentUser: DONA, rolePermissions: {}, salvarPermissoesCargo });
    renderWithProviders(<UsuariosTab sz={sz} />);

    expect(screen.getByRole("status")).toHaveTextContent(NAO_LIDA);
    for (const botao of celulasDaMatriz()) expect(botao).toBeDisabled();
    await user.click(celula("Relatórios", "caixa"));
    expect(salvarPermissoesCargo).not.toHaveBeenCalled();
  });

  it("enquanto a carga não termina, a tela diz que está lendo, e não que falhou", () => {
    setAppMock({ users: [DONA], currentUser: DONA, rolePermissions: {}, loading: true });
    renderWithProviders(<UsuariosTab sz={sz} />);

    expect(screen.getByRole("status")).toHaveTextContent("Lendo as permissões dos cargos deste estabelecimento…");
    expect(screen.queryByText(NAO_LIDA)).toBeNull();
    for (const botao of celulasDaMatriz()) expect(botao).toBeDisabled();
  });

  it("com a matriz lida, a célula grava o cargo a partir dela, sem aviso nenhum", async () => {
    const user = userEvent.setup();
    const salvarPermissoesCargo = vi.fn(() => Promise.resolve({ error: null }));
    const matriz = montarMapaCargos([{ role: "caixa", permissions: { pdv: true, estoque: true } }]);
    setAppMock({ users: [DONA], currentUser: DONA, rolePermissions: matriz, salvarPermissoesCargo });
    renderWithProviders(<UsuariosTab sz={sz} />);

    expect(screen.queryByRole("status")).toBeNull();
    await user.click(celula("Relatórios", "caixa"));
    expect(salvarPermissoesCargo).toHaveBeenCalledWith("caixa", { ...matriz.caixa, relatorio: true });
    expect(salvarPermissoesCargo.mock.calls[0][1].estoque).toBe(true);
  });
});

// Ajuste da revisão da rodada 297, segunda volta: o quadro "Acesso deste
// funcionário" grava o ajuste da pessoa como a diferença para o mapa do cargo. Com
// a matriz não lida, esse mapa era o padrão de fábrica, e marcar um acesso
// descartava toda restrição da pessoa que coincidia com ele: o João, sem
// Relatórios por exceção num estabelecimento que dá Relatórios ao caixa, voltava
// a ter Relatórios ao salvar, sem aviso.
describe("UsuariosTab, o acesso de um funcionário com a matriz não lida não se edita (rodada 297)", () => {
  const DONA = { id: 1, name: "Dona", username: "dona", role: "admin", auth_id: "auth-1", active: true, permissoesOverride: null };
  const JOAO = { id: 9, name: "João", username: "joao", role: "caixa", auth_id: "auth-9", active: true, permissoesOverride: { relatorio: false } };
  // O estabelecimento dá Relatórios ao caixa; o João tem a exceção que tira.
  const MATRIZ = montarMapaCargos([{ role: "caixa", permissions: { palm: true, relatorio: true } }]);
  const TRAVADO = "Não conseguimos ler as permissões dos cargos deste estabelecimento. Para não apagar o que já está salvo, o acesso deste funcionário fica travado até a leitura dar certo. O resto do cadastro pode ser salvo normalmente. Recarregue a página para tentar de novo.";
  let updateUser;

  async function editarJoao(user, rolePermissions, extra = {}) {
    updateUser = vi.fn(() => Promise.resolve({ error: null }));
    setAppMock({ users: [DONA, JOAO], currentUser: DONA, rolePermissions, updateUser, ...extra });
    renderWithProviders(<UsuariosTab sz={sz} />);
    await user.click(within(screen.getByText("@joao").closest("tr")).getByRole("button", { name: "Editar" }));
    await screen.findByText("Editar Usuário");
  }
  const quadro = () => screen.getByText("Acesso deste funcionário").closest(".perm-override");
  const acesso = (nome) => within(quadro()).getByRole("button", { name: new RegExp(nome) });
  const salvar = (user) => user.click(screen.getByText("Salvar Alterações"));

  it("com a matriz lida, marcar um acesso guarda a exceção que a pessoa já tinha", async () => {
    const user = userEvent.setup();
    await editarJoao(user, MATRIZ);
    expect(screen.queryByText(TRAVADO)).toBeNull();
    expect(acesso("Relatórios")).toHaveAttribute("aria-pressed", "false");

    await user.click(acesso("Estoque"));
    await salvar(user);
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1));
    expect(updateUser.mock.calls[0][1].permissions).toEqual({ relatorio: false, estoque: true });
  });

  it("sem a matriz lida, os acessos e o Seguir o cargo ficam travados, a tela diz por quê, e salvar o resto guarda a exceção", async () => {
    const user = userEvent.setup();
    await editarJoao(user, {});

    expect(within(quadro()).getByText(TRAVADO)).toBeInTheDocument();
    for (const botao of within(quadro()).getAllByRole("button")) expect(botao).toBeDisabled();
    expect(acesso("Estoque")).toHaveAccessibleDescription(TRAVADO);
    expect(within(quadro()).getByRole("button", { name: "Seguir o cargo" })).toHaveAccessibleDescription(TRAVADO);

    await user.click(acesso("Estoque"));
    await user.click(within(quadro()).getByRole("button", { name: "Seguir o cargo" }));
    await user.type(screen.getByPlaceholderText("Ex: João Silva"), " Silva");
    await salvar(user);
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1));
    // Antes do ajuste: { estoque: true }, e o João voltava a ter Relatórios.
    expect(updateUser.mock.calls[0][1]).toEqual(expect.objectContaining({ name: "João Silva", permissions: { relatorio: false } }));
  });

  it("enquanto a carga não termina, o quadro diz que está lendo, e os acessos esperam", async () => {
    const user = userEvent.setup();
    await editarJoao(user, {}, { loading: true });

    expect(within(quadro()).getByText("Lendo as permissões dos cargos deste estabelecimento…")).toBeInTheDocument();
    expect(screen.queryByText(TRAVADO)).toBeNull();
    expect(acesso("Estoque")).toBeDisabled();
  });
});

// Rodada 318 (TD081, decisão do dono de 2026-12-29, "Parar de oferecer"): a tela
// oferecia o Cadastro de produtos ao caixa e ao garçom, e o banco nunca aceitou a
// gravação deles. A opção não aparece mais para os dois; para o gerente e o
// administrador continua como era.
describe("UsuariosTab, Cadastro de produtos não é oferecido ao caixa nem ao garçom (rodada 318)", () => {
  const DONA = { id: 1, name: "Dona", username: "dona", role: "admin", auth_id: "auth-1", active: true, permissoesOverride: null };
  const pessoa = (role, permissoesOverride = null) => ({ id: 9, name: "Maria Souza", username: "maria", role, auth_id: "auth-9", active: true, permissoesOverride });
  const SO_DA_GERENCIA = "Só gerente e administrador podem ter este acesso.";
  // O estabelecimento que tinha ligado para os dois cargos antes desta rodada.
  const LIGADA_ANTES = montarMapaCargos([
    { role: "caixa", permissions: { produtos: true, relatorio: true } },
    { role: "garcom", permissions: { produtos: true } },
  ]);
  let updateUser;
  let salvarPermissoesCargo;

  function abrir(users = [DONA], rolePermissions = LIGADA_ANTES) {
    updateUser = vi.fn(() => Promise.resolve({ error: null }));
    salvarPermissoesCargo = vi.fn(() => Promise.resolve({ error: null }));
    setAppMock({ users, currentUser: DONA, addUser, updateUser, rolePermissions, salvarPermissoesCargo });
    renderWithProviders(<UsuariosTab sz={sz} />);
  }
  async function editar(user, quem, rolePermissions) {
    abrir([DONA, quem], rolePermissions);
    await user.click(within(screen.getByText("@maria").closest("tr")).getByRole("button", { name: "Editar" }));
    await screen.findByText("Editar Usuário");
  }
  const quadro = () => within(screen.getByText("Acesso deste funcionário").closest(".perm-override"));
  const opcao = () => quadro().queryByRole("button", { name: /Cadastro de produtos/ });
  const acesso = (nome) => quadro().getByRole("button", { name: new RegExp(nome) });
  const cargo = (user, nome) => user.click(screen.getByRole("button", { name: nome }));
  const salvar = async (user) => {
    await user.click(screen.getByText("Salvar Alterações"));
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1));
    return updateUser.mock.calls[0][1];
  };
  const celulasDe = (permissao) => {
    const linha = within(document.querySelector(".perm-matriz")).getByText(permissao).closest("tr");
    return [...linha.querySelectorAll("td")].slice(1); // garçom, caixa, gerente, administrador
  };

  it("na tabela por cargo, só o gerente e o administrador têm o quadrinho, e a célula vazia diz por quê", async () => {
    const user = userEvent.setup();
    abrir();
    const [garcom, caixa, gerente, admin] = celulasDe("Cadastro de produtos");
    for (const celula of [garcom, caixa]) {
      expect(within(celula).queryByRole("button")).toBeNull();
      expect(within(celula).getByRole("img", { name: SO_DA_GERENCIA })).toHaveAttribute("title", SO_DA_GERENCIA);
    }
    expect(within(admin).getByRole("button")).toBeDisabled();
    expect(within(gerente).getByRole("button")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Criar e editar produtos do cardápio. Vale para gerente e administrador.")).toBeInTheDocument();
    // As linhas que servem a todos continuam com os quatro quadrinhos.
    for (const celula of celulasDe("Clientes")) expect(within(celula).getByRole("button")).toBeInTheDocument();

    await user.click(within(gerente).getByRole("button"));
    expect(salvarPermissoesCargo).toHaveBeenCalledWith("gerente", { ...LIGADA_ANTES.gerente, produtos: false });
  });

  it("mudar outra permissão do caixa que tinha a opção ligada grava as outras como estavam, e ela desligada", async () => {
    const user = userEvent.setup();
    abrir();
    await user.click(within(celulasDe("Estoque")[1]).getByRole("button"));
    expect(salvarPermissoesCargo).toHaveBeenCalledTimes(1);
    expect(salvarPermissoesCargo.mock.calls[0]).toEqual(["caixa", { ...LIGADA_ANTES.caixa, estoque: true, relatorio: true, produtos: false }]);
  });

  it("abrir a tela não grava nada sozinho", () => {
    abrir([DONA, pessoa("caixa", { produtos: true })]);
    expect(updateUser).not.toHaveBeenCalled();
    expect(salvarPermissoesCargo).not.toHaveBeenCalled();
  });

  it.each(["caixa", "garcom"])("no cadastro do %s a opção não aparece, e as que servem a ele continuam", async (role) => {
    const user = userEvent.setup();
    await editar(user, pessoa(role));
    expect(opcao()).toBeNull();
    for (const nome of ["Palm, tirar pedidos", "Cozinha", "Clientes"]) expect(acesso(nome)).toBeEnabled();
  });

  it.each(["gerente", "admin"])("no cadastro do %s a opção aparece ligada e pode ser tirada", async (role) => {
    const user = userEvent.setup();
    await editar(user, pessoa(role));
    expect(opcao()).toHaveAttribute("aria-pressed", "true");
    await user.click(opcao());
    expect(opcao()).toHaveAttribute("aria-pressed", "false");
    expect((await salvar(user)).permissions).toEqual({ produtos: false });
  });

  // Integração da rodada 319: o quadro do garçom ficou com três acessos, e nada nele dizia
  // por que os outros não estavam ali nem o que fazer.
  it.each([["garcom", "Garçom"], ["caixa", "Caixa"]])("no cadastro do %s, o quadro diz por que faltam acessos e o que fazer", async (role, nome) => {
    const user = userEvent.setup();
    await editar(user, pessoa(role));
    expect(quadro().getByText(`Os outros acessos não servem ao cargo ${nome}. Para liberar um deles, mude o cargo da pessoa.`)).toBeInTheDocument();
  });

  it("no do gerente e do administrador nada falta, e trocar o cargo no formulário mostra a frase", async () => {
    const user = userEvent.setup();
    await editar(user, pessoa("gerente"));
    expect(quadro().queryByText(/não servem ao cargo/)).toBeNull();
    await cargo(user, /^Garçom/);
    expect(quadro().getByText(/não servem ao cargo Garçom/)).toBeInTheDocument();
    await cargo(user, /^Administrador/);
    expect(quadro().queryByText(/não servem ao cargo/)).toBeNull();
  });

  // O caixa sem a Frente de Caixa que virou garçom: mexer noutro acesso apagava a exceção
  // escondida, e ele a ganharia ao voltar a caixa.
  it("mexer noutro acesso guarda o desligado que não serve ao cargo, que a tela não mostra", async () => {
    const user = userEvent.setup();
    await editar(user, pessoa("garcom", { pdv: false }));
    const antes = acesso("Clientes").getAttribute("aria-pressed") === "true";
    await user.click(acesso("Clientes"));
    expect((await salvar(user)).permissions).toEqual({ pdv: false, clientes: !antes });
  });

  it("Seguir o cargo limpa também o que a tela não mostra", async () => {
    const user = userEvent.setup();
    await editar(user, pessoa("garcom", { pdv: false }));
    await user.click(acesso("Clientes"));
    await user.click(quadro().getByRole("button", { name: "Seguir o cargo" }));
    expect((await salvar(user)).permissions).toBeNull();
  });

  it("salvar de novo o caixa que tinha a opção ligada não falha e guarda as outras exceções", async () => {
    const user = userEvent.setup();
    await editar(user, pessoa("caixa", { produtos: true, estoque: true, clientes: false }));
    expect(screen.getByText("Personalizado, difere do cargo em algumas permissões.")).toBeInTheDocument();
    expect(await salvar(user)).toEqual({ name: "Maria Souza", role: "caixa", permissions: { estoque: true, clientes: false } });
  });

  it("quem só tinha essa exceção volta a seguir o cargo", async () => {
    const user = userEvent.setup();
    await editar(user, pessoa("garcom", { produtos: true }));
    expect(screen.getByText(/Segue o cargo Garçom/)).toBeInTheDocument();
    expect(quadro().queryByRole("button", { name: "Seguir o cargo" })).toBeNull();
    expect((await salvar(user)).permissions).toBeNull();
  });

  it("trocar de gerente para caixa tira a opção, e o que estava ligado deixa de valer", async () => {
    const user = userEvent.setup();
    // O gerente deste estabelecimento não tem produtos; a Maria tem, por exceção.
    const semProdutos = montarMapaCargos([{ role: "gerente", permissions: { produtos: false } }]);
    await editar(user, pessoa("gerente", { produtos: true, clientes: false }), semProdutos);
    expect(opcao()).toHaveAttribute("aria-pressed", "true");

    await cargo(user, "Caixa");
    expect(opcao()).toBeNull();
    // Voltar antes de salvar devolve a exceção do gerente, como já era com as outras.
    await cargo(user, "Gerente");
    expect(opcao()).toHaveAttribute("aria-pressed", "true");

    await cargo(user, "Caixa");
    expect(await salvar(user)).toEqual(expect.objectContaining({ role: "caixa", permissions: { clientes: false } }));
  });

  it("o gerente sem Cadastro de produtos que vira caixa segue o cargo na tela, e a retirada fica guardada para ele não a ganhar se voltar", async () => {
    const user = userEvent.setup();
    await editar(user, pessoa("gerente", { produtos: false }));
    await cargo(user, "Caixa");
    expect(screen.getByText(/Segue o cargo Caixa/)).toBeInTheDocument();
    expect((await salvar(user)).permissions).toEqual({ produtos: false });
  });

  it("promover o caixa a gerente mostra a opção ligada, como a de qualquer gerente", async () => {
    const user = userEvent.setup();
    await editar(user, pessoa("caixa"));
    await cargo(user, "Gerente");
    expect(opcao()).toHaveAttribute("aria-pressed", "true");
    expect(acesso("Relatórios")).toHaveAttribute("aria-pressed", "true");
  });
});

// Rodada 319 (TD113, decisão do dono de 2026-12-30, "Parar de oferecer"): some da tela
// o que não funciona para o cargo, e "Transferir comandas", que não mudava nada.
describe("UsuariosTab, só é oferecido o que funciona para o cargo (rodada 319)", () => {
  const DONA = { id: 1, name: "Dona", username: "dona", role: "admin", auth_id: "auth-1", active: true, permissoesOverride: null };
  const pessoa = (role, permissoesOverride = null) => ({ id: 9, name: "Maria Souza", username: "maria", role, auth_id: "auth-9", active: true, permissoesOverride });
  const GERENCIA = "Só gerente e administrador podem ter este acesso.";
  const DO_CAIXA = "Só caixa, gerente e administrador podem ter este acesso.";
  // Os rótulos que cada cargo vê, na ordem da tela.
  const TODOS = ["Frente de Caixa (PDV)", "Palm, tirar pedidos", "Cadastro de produtos", "Estoque", "Cozinha (KDS)", "Clientes", "Relatórios", "Financeiro", "Configurações", "Jarvas, o assistente"];
  const DO_CARGO = {
    garcom: ["Palm, tirar pedidos", "Cozinha (KDS)", "Clientes"],
    caixa: ["Frente de Caixa (PDV)", "Palm, tirar pedidos", "Estoque", "Cozinha (KDS)", "Clientes", "Relatórios"],
    gerente: TODOS,
    admin: TODOS,
  };
  const COLUNAS = ["garcom", "caixa", "gerente", "admin"];
  let updateUser;
  let salvarPermissoesCargo;

  function abrir(users = [DONA], rolePermissions = montarMapaCargos([]), currentUser = DONA) {
    updateUser = vi.fn(() => Promise.resolve({ error: null }));
    salvarPermissoesCargo = vi.fn(() => Promise.resolve({ error: null }));
    setAppMock({ users, currentUser, addUser, updateUser, rolePermissions, salvarPermissoesCargo });
    renderWithProviders(<UsuariosTab sz={sz} />);
  }
  async function editar(user, quem, rolePermissions) {
    abrir([DONA, quem], rolePermissions);
    await user.click(within(screen.getByText("@maria").closest("tr")).getByRole("button", { name: "Editar" }));
    await screen.findByText("Editar Usuário");
  }
  const quadro = () => within(screen.getByText("Acesso deste funcionário").closest(".perm-override"));
  const noQuadro = () => [...document.querySelectorAll(".perm-override__label")].map((e) => e.textContent);
  const linhas = () => [...document.querySelectorAll(".perm-matriz__row")];
  const linha = (rotulo) => linhas().find((l) => l.querySelector(".perm-matriz__perm-label").textContent === rotulo);
  const celula = (rotulo, cargo) => within(linha(rotulo).querySelectorAll("td")[1 + COLUNAS.indexOf(cargo)]);
  const salvar = async (user) => {
    await user.click(screen.getByText("Salvar Alterações"));
    await waitFor(() => expect(updateUser).toHaveBeenCalledTimes(1));
    return updateUser.mock.calls[0][1];
  };

  it("na tabela por cargo, cada linha tem quadrinho só para quem pode ter o acesso, e a célula vazia diz quem pode", () => {
    abrir();
    expect(linhas().map((l) => l.querySelector(".perm-matriz__perm-label").textContent)).toEqual(TODOS);
    for (const rotulo of TODOS) for (const cargo of COLUNAS) {
      const quando = `${rotulo}, ${cargo}`;
      if (DO_CARGO[cargo].includes(rotulo)) {
        expect(celula(rotulo, cargo).queryByRole("button"), quando).not.toBeNull();
        expect(celula(rotulo, cargo).queryByRole("img"), quando).toBeNull();
        continue;
      }
      const frase = DO_CARGO.caixa.includes(rotulo) ? DO_CAIXA : GERENCIA;
      expect(celula(rotulo, cargo).queryByRole("button"), quando).toBeNull();
      expect(celula(rotulo, cargo).getByRole("img", { name: frase }), quando).toHaveAttribute("title", frase);
    }
  });

  it("a descrição da linha diz para quem vale, sem precisar passar o mouse", () => {
    abrir();
    expect(document.querySelector(".perm-matriz__nota")).toHaveTextContent(/Onde não há quadrinho, o acesso não serve ao cargo\./);
    const descricao = (rotulo) => linha(rotulo).querySelector(".perm-matriz__perm-desc").textContent;
    for (const rotulo of ["Financeiro", "Configurações", "Jarvas, o assistente"]) expect(descricao(rotulo)).toMatch(/Vale para gerente e administrador\.$/);
    for (const rotulo of ["Frente de Caixa (PDV)", "Estoque", "Relatórios"]) expect(descricao(rotulo)).toMatch(/Vale para caixa, gerente e administrador\.$/);
  });

  it.each(COLUNAS)("no cadastro do %s só aparecem os acessos que servem a ele", async (role) => {
    const user = userEvent.setup();
    await editar(user, pessoa(role));
    expect(noQuadro()).toEqual(DO_CARGO[role]);
  });

  it("trocar o cargo no formulário troca os acessos oferecidos na hora", async () => {
    const user = userEvent.setup();
    await editar(user, pessoa("garcom"));
    await user.click(screen.getByRole("button", { name: "Caixa" }));
    expect(noQuadro()).toEqual(DO_CARGO.caixa);
    await user.click(screen.getByRole("button", { name: "Gerente" }));
    expect(noQuadro()).toEqual(TODOS);
    await user.click(screen.getByRole("button", { name: "Garçom" }));
    expect(noQuadro()).toEqual(DO_CARGO.garcom);
  });

  it("quem tinha ligado o que não serve: salvar guarda as outras exceções e tira só essas", async () => {
    const user = userEvent.setup();
    await editar(user, pessoa("caixa", { financeiro: true, configuracoes: true, jarvas: true, relatorio: true, clientes: false }));
    expect(screen.getByText("Personalizado, difere do cargo em algumas permissões.")).toBeInTheDocument();
    expect((await salvar(user)).permissions).toEqual({ relatorio: true, clientes: false });
  });

  it("o garçom que só tinha essas exceções segue o cargo na tela e ao salvar", async () => {
    const user = userEvent.setup();
    await editar(user, pessoa("garcom", { pdv: true, estoque: true, relatorio: true, financeiro: true }));
    expect(screen.getByText(/Segue o cargo Garçom/)).toBeInTheDocument();
    expect(quadro().queryByRole("button", { name: "Seguir o cargo" })).toBeNull();
    expect((await salvar(user)).permissions).toBeNull();
  });

  it("marcar uma permissão do cargo com a matriz antiga grava as outras como estavam, e desligadas as que não servem", async () => {
    const user = userEvent.setup();
    const antiga = montarMapaCargos([
      { role: "caixa", permissions: { transferir: false, financeiro: true, configuracoes: true, relatorio: true, clientes: false } },
    ]);
    abrir([DONA], antiga);
    expect(salvarPermissoesCargo).not.toHaveBeenCalled(); // abrir a tela não grava nada
    await user.click(celula("Estoque", "caixa").getByRole("button"));
    expect(salvarPermissoesCargo.mock.calls).toEqual([["caixa", {
      pdv: true, palm: true, produtos: false, estoque: true, cozinha: true, clientes: false,
      relatorio: true, financeiro: false, configuracoes: false, jarvas: false,
    }]]);
  });

  it("a exceção guardada só em Transferir comandas não aparece como diferença, e salvar não falha", async () => {
    const user = userEvent.setup();
    await editar(user, pessoa("caixa", { transferir: false }));
    expect(screen.getByText(/Segue o cargo Caixa/)).toBeInTheDocument();
    expect(quadro().queryByRole("button", { name: "Seguir o cargo" })).toBeNull();
    expect(quadro().queryByText(/Transferir/)).toBeNull();
    await salvar(user);
    expect(screen.queryByText("Editar Usuário")).toBeNull(); // salvou e fechou
  });

  it("quem tem Transferir comandas guardada junto com outra exceção continua com a outra", async () => {
    const user = userEvent.setup();
    await editar(user, pessoa("caixa", { transferir: false, relatorio: true }));
    expect(screen.getByText("Personalizado, difere do cargo em algumas permissões.")).toBeInTheDocument();
    expect((await salvar(user)).permissions).toMatchObject({ relatorio: true });
  });

  it("o gerente que confere a tabela vê as mesmas células vazias", () => {
    abrir([DONA], montarMapaCargos([]), { id: 2, name: "Geraldo", username: "geraldo", role: "gerente" });
    expect(celula("Financeiro", "caixa").getByRole("img", { name: GERENCIA })).toBeInTheDocument();
    expect(celula("Estoque", "garcom").getByRole("img", { name: DO_CAIXA })).toBeInTheDocument();
  });
});
