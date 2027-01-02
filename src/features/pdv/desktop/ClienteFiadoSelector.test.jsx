// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

/**
 * Rodada 317, ajuste da revisão: a busca que falhou (sem internet) terminava sem
 * ninguém na lista, e o seletor oferecia cadastrar o nome digitado, como se ele não
 * existisse. O cadastro também falhava, com "TypeError: Failed to fetch" na tela. Vale
 * para o fechamento da conta, para o cliente na comanda e para o quadro das vendas
 * guardadas, que usam o mesmo seletor.
 */

vi.mock("@/features/clientes/dados/clientes", () => ({ listarClientes: vi.fn(), cadastrarCliente: vi.fn() }));

import { listarClientes, cadastrarCliente } from "@/features/clientes/dados/clientes";
import ClienteFiadoSelector from "./ClienteFiadoSelector";

const SEM_REDE = { message: "TypeError: Failed to fetch" };
const MARIA = { id: "cli-1", nome: "Maria Nova", telefone: "11988887777" };

let onSelecionar;
const montar = (props = {}) => {
  onSelecionar = vi.fn();
  return render(<ClienteFiadoSelector cliente={null} onSelecionar={onSelecionar} usuario="carla" placeholder="Busque" {...props} />);
};
const digitar = (texto) => fireEvent.change(screen.getByPlaceholderText("Busque"), { target: { value: texto } });
const esperar = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const buscar = async (texto) => { digitar(texto); await esperar(400); };
const cadastro = () => screen.queryByRole("button", { name: /Cadastrar "/ });
const abrirCadastro = async () => {
  await buscar("José");
  fireEvent.click(cadastro());
  fireEvent.change(screen.getByPlaceholderText("(00) 00000-0000"), { target: { value: "11977776666" } });
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  listarClientes.mockResolvedValue({ data: [], error: null });
  cadastrarCliente.mockResolvedValue({ data: MARIA, error: null });
});
afterEach(() => { vi.useRealTimers(); });

describe("ClienteFiadoSelector, a busca", () => {
  it("lista quem achou, e escolher devolve o cliente", async () => {
    listarClientes.mockResolvedValue({ data: [MARIA], error: null });
    montar();
    await buscar("Maria");
    expect(cadastro()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Maria Nova/ }));
    expect(onSelecionar).toHaveBeenCalledWith(MARIA);
  });

  it("sem ninguém com esse nome, oferece o cadastro, só depois da resposta", async () => {
    montar();
    digitar("José");
    expect(cadastro()).toBeNull();
    await esperar(400);
    expect(cadastro()).toHaveTextContent('+ Cadastrar "José" como novo cliente');
  });

  it("sem internet, diz isso em português e não oferece o cadastro", async () => {
    listarClientes.mockResolvedValue({ data: null, error: SEM_REDE });
    montar();
    await buscar("Maria");
    expect(screen.getByRole("alert")).toHaveTextContent("Não deu para buscar, sem internet.");
    expect(cadastro()).toBeNull();
    // Continuar digitando não faz o botão aparecer entre uma falha e outra.
    digitar("Maria N");
    expect(cadastro()).toBeNull();
  });

  it("a falha que não é da internet também não oferece o cadastro", async () => {
    listarClientes.mockResolvedValue({ data: null, error: { code: "42501", message: "permission denied for table clientes" } });
    montar();
    await buscar("Maria");
    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível buscar clientes agora.");
    expect(cadastro()).toBeNull();
  });

  it("a busca que falhou tira da tela a lista do nome anterior", async () => {
    listarClientes.mockResolvedValueOnce({ data: [MARIA], error: null }).mockResolvedValueOnce({ data: null, error: SEM_REDE });
    montar();
    await buscar("Maria");
    await buscar("João");
    expect(screen.queryByRole("button", { name: /Maria Nova/ })).toBeNull();
  });

  it("quando a internet volta, a busca seguinte apaga o aviso e lista", async () => {
    listarClientes.mockResolvedValueOnce({ data: null, error: SEM_REDE }).mockResolvedValueOnce({ data: [MARIA], error: null });
    montar();
    await buscar("Mari");
    await buscar("Maria");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: /Maria Nova/ })).toBeInTheDocument();
  });

  // Integração da rodada 317 (menor da revisão do ajuste): a frase dizia "Sem internet
  // agora" e ficava na tela depois de a internet voltar; para buscar o mesmo nome, era
  // preciso mudar o texto do campo.
  it("quando a internet volta, a busca que falhou se refaz sozinha, com o mesmo nome", async () => {
    listarClientes.mockResolvedValueOnce({ data: null, error: SEM_REDE }).mockResolvedValueOnce({ data: [MARIA], error: null });
    montar();
    await buscar("Maria");
    expect(screen.getByRole("alert")).toBeInTheDocument();
    act(() => { window.dispatchEvent(new Event("online")); });
    await esperar(400);
    expect(listarClientes.mock.calls).toEqual([[{ busca: "Maria" }], [{ busca: "Maria" }]]);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: /Maria Nova/ })).toBeInTheDocument();
    // A busca que deu certo não se refaz a cada volta da internet.
    act(() => { window.dispatchEvent(new Event("online")); });
    await esperar(400);
    expect(listarClientes).toHaveBeenCalledTimes(2);
  });

  it("para a internet que cai sem o navegador avisar, há o Buscar de novo", async () => {
    listarClientes.mockResolvedValueOnce({ data: null, error: SEM_REDE }).mockResolvedValueOnce({ data: [MARIA], error: null });
    montar();
    await buscar("Maria");
    fireEvent.click(screen.getByRole("button", { name: "Buscar de novo" }));
    await esperar(400);
    expect(screen.getByRole("button", { name: /Maria Nova/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Buscar de novo" })).toBeNull();
  });

  it("apagar o nome e digitar o mesmo de novo não oferece o cadastro de quem já existe", async () => {
    listarClientes.mockResolvedValue({ data: [MARIA], error: null });
    montar();
    await buscar("Maria");
    digitar("");
    digitar("Maria");
    expect(cadastro()).toBeNull();
  });

  it("a resposta atrasada de um nome que já mudou não vale para o nome de agora", async () => {
    let responder;
    listarClientes.mockImplementationOnce(() => new Promise((resolver) => { responder = resolver; }));
    montar();
    await buscar("Ma");
    digitar("");
    await act(async () => { responder({ data: [MARIA], error: null }); });
    digitar("João");
    expect(screen.queryByRole("button", { name: /Maria Nova/ })).toBeNull();
    expect(screen.queryByText("Buscando...")).toBeNull();
    await esperar(400);
    expect(cadastro()).toHaveTextContent("João");
  });
});

describe("ClienteFiadoSelector, o cadastro rápido", () => {
  it("cadastra e usa", async () => {
    montar();
    await abrirCadastro();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cadastrar e usar" })); });
    expect(cadastrarCliente).toHaveBeenCalledWith({ nome: "José", telefone: "(11) 97777-6666" }, "carla");
    expect(onSelecionar).toHaveBeenCalledWith(MARIA);
  });

  it("sem internet, o erro sai em português, e o que foi digitado fica", async () => {
    cadastrarCliente.mockResolvedValue({ data: null, error: SEM_REDE });
    montar();
    await abrirCadastro();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cadastrar e usar" })); });
    expect(screen.getByRole("alert")).toHaveTextContent("Sem internet agora, e o cadastro não foi confirmado. Quando ela voltar, toque em Cadastrar e usar de novo.");
    expect(screen.queryByText(/fetch/i)).toBeNull();
    expect(screen.getByPlaceholderText("(00) 00000-0000")).toHaveValue("(11) 97777-6666");
    expect(onSelecionar).not.toHaveBeenCalled();
  });

  it("a recusa com frase pronta continua dizendo o motivo", async () => {
    cadastrarCliente.mockResolvedValue({ data: null, error: { message: "Já existe um cliente com esse telefone: Maria Nova." } });
    montar();
    await abrirCadastro();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cadastrar e usar" })); });
    expect(screen.getByRole("alert")).toHaveTextContent("Já existe um cliente com esse telefone: Maria Nova.");
  });
});

// O quadro das vendas guardadas diz aqui quando o login do navegador não é o da tela.
describe("ClienteFiadoSelector, com um impedimento de quem o usa", () => {
  it("não busca, não cadastra e mostra o motivo", async () => {
    let motivo = null;
    montar({ impedimento: () => motivo });
    await abrirCadastro();
    motivo = "Entre de novo.";
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cadastrar e usar" })); });
    expect(cadastrarCliente).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Entre de novo.");

    listarClientes.mockClear();
    await buscar("Maria");
    expect(listarClientes).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Entre de novo.");
  });

  it("a lista que chega depois de o impedimento aparecer não vai para a tela", async () => {
    let motivo = null;
    listarClientes.mockImplementation(async () => { motivo = "Entre de novo."; return { data: [MARIA], error: null }; });
    montar({ impedimento: () => motivo });
    await buscar("Maria");
    expect(screen.queryByRole("button", { name: /Maria Nova/ })).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("Entre de novo.");
  });
});
