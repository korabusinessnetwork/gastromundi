// @vitest-environment jsdom
//
// Run 6, leva 3 — a taxa de entrega na tela precisa ser a do endereço que
// está na tela.
//
// O defeito: o recálculo tem 700 ms de debounce, e o "Calculando a taxa de
// entrega…" só era ligado DENTRO do timer. Nesses 700 ms a taxa exibida
// ainda era a do endereço anterior e o botão "Ir para o pagamento"
// continuava liberado. Dava tempo de trocar o bairro e avançar levando a
// taxa velha: o cliente via R$ 7,50 num endereço que custa R$ 20 (ou que
// nem é atendido). O servidor recalcula na hora de gravar, então a conta
// certa só aparecia no último clique — cobrado a mais, ou recusado depois
// de ter preenchido tudo.
//
// Sem userEvent nem shouldAdvanceTime de propósito: aqui o que se mede é
// exatamente a janela entre a digitação e o disparo do debounce, e ela
// precisa ser controlada no relógio, não no tempo real da máquina.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useState } from "react";
import { render, screen, act, fireEvent } from "@testing-library/react";

const SLUG = "resto";

const { mockCalcularTaxa, mockViaCep, mockGeocodificar } = vi.hoisted(() => ({
  mockCalcularTaxa: vi.fn(),
  mockViaCep: vi.fn(),
  mockGeocodificar: vi.fn(),
}));

vi.mock("@/lib/supabase", async () => {
  const { createMockSupabase } = await import("@/test/mockSupabase");
  return { supabase: createMockSupabase() };
});

// Só as idas à rede viram dublê — cepCompleto, formatarCep e formatarPreco
// continuam reais.
vi.mock("@/features/delivery/delivery", async () => {
  const real = await vi.importActual("@/features/delivery/delivery");
  return {
    ...real,
    calcularTaxaEntrega: mockCalcularTaxa,
    buscarEnderecoViaCep: mockViaCep,
    localizarEndereco: mockGeocodificar,
  };
});

import CheckoutEntrega from "./CheckoutEntrega";

const ENTREGA_INICIAL = {
  nome: "",
  telefone: "",
  cep: "",
  bairro: "",
  rua: "",
  numero: "",
  complemento: "",
  taxa: 0,
};

/** Segura o estado da entrega como a CardapioPage segura (patch por patch). */
function Palco({ onAvancar, permiteRetirada = false, enderecoRetirada = "", aoMudar }) {
  const [dados, setDados] = useState(ENTREGA_INICIAL);
  return (
    <CheckoutEntrega
      slug={SLUG}
      dados={dados}
      permiteRetirada={permiteRetirada}
      enderecoRetirada={enderecoRetirada}
      onMudar={(patch) => {
        aoMudar?.(patch);
        setDados((d) => ({ ...d, ...patch }));
      }}
      onVoltar={() => {}}
      onAvancar={onAvancar}
    />
  );
}

// O rótulo do CEP passou a dizer "CEP (opcional)" — casar pelo começo
// mantém os testes falando a língua da tela sem prender no sufixo.
const campo = (rotulo) =>
  screen.getByLabelText(new RegExp(`^${rotulo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
const avancar = () => screen.getByRole("button", { name: "Ir para o pagamento" });
const calculando = () => screen.queryByText("Calculando a taxa de entrega…");

function digitar(rotulo, valor) {
  fireEvent.change(campo(rotulo), { target: { value: valor } });
}

/** Deixa o debounce estourar e as promessas assentarem. */
async function assentar(ms = 800) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
  await act(async () => {});
  await act(async () => {});
}

// Telefone válido de verdade: ele passou a ser obrigatório, e é o único
// caminho do estabelecimento até o cliente quando o pedido trava.
const TELEFONE = "11912345678";

/** Nome + telefone + endereço + CEP completo, com a taxa já resolvida. */
async function preencherAteTaxa(onAvancar = vi.fn()) {
  await act(async () => {
    render(<Palco onAvancar={onAvancar} />);
  });
  digitar("Seu nome", "Ana");
  digitar("Telefone", TELEFONE);
  digitar("Rua", "Rua X");
  digitar("Número", "10");
  digitar("CEP", "90000000");
  await assentar();
  return onAvancar;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockViaCep.mockResolvedValue({ data: null, error: null });
  mockGeocodificar.mockResolvedValue({ data: null, error: null });
  mockCalcularTaxa.mockResolvedValue({ data: { ok: true, taxa: 7.5 }, error: null });
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("CheckoutEntrega, a taxa na tela é a do endereço na tela (Run 6, leva 3)", () => {
  it("com a taxa calculada, o avanço libera com o valor certo", async () => {
    await preencherAteTaxa();

    expect(avancar()).toBeEnabled();
    expect(calculando()).toBeNull();
    expect(screen.getByText("R$ 7,50")).toBeInTheDocument();
  });

  it("trocar o bairro tranca o avanço na hora, antes do debounce disparar", async () => {
    await preencherAteTaxa();
    expect(avancar()).toBeEnabled();

    // Sem adiantar um milissegundo sequer: é exatamente esta janela que
    // deixava passar o pedido com a taxa do endereço anterior.
    digitar("Bairro", "Zona Rural");

    expect(avancar()).toBeDisabled();
    expect(calculando()).toBeInTheDocument();
  });

  it("trocar a rua também tranca, no modo por km o preço vem da coordenada", async () => {
    await preencherAteTaxa();

    digitar("Rua", "Rua Muito Longe");
    digitar("Número", "9000");

    expect(avancar()).toBeDisabled();
  });

  it("quando a taxa nova chega, o avanço volta já com o valor novo", async () => {
    await preencherAteTaxa();

    mockCalcularTaxa.mockResolvedValue({ data: { ok: true, taxa: 20 }, error: null });
    digitar("Bairro", "Zona Rural");
    await assentar();

    expect(avancar()).toBeEnabled();
    expect(calculando()).toBeNull();
    expect(screen.getByText("R$ 20,00")).toBeInTheDocument();
    expect(screen.queryByText("R$ 7,50")).toBeNull();
  });

  it("endereço novo fora da área não avança com a taxa velha no bolso", async () => {
    const onAvancar = vi.fn();
    await preencherAteTaxa(onAvancar);

    mockCalcularTaxa.mockResolvedValue({ data: { ok: false }, error: null });
    digitar("Bairro", "Outra Cidade");
    await assentar();

    expect(avancar()).toBeDisabled();
    expect(screen.getByText(/fora da nossa área de entrega/)).toBeInTheDocument();
    fireEvent.click(avancar());
    expect(onAvancar).not.toHaveBeenCalled();
  });

  it("apagar um dígito do CEP some com o 'calculando' em vez de deixá-lo girando", async () => {
    await act(async () => {
      render(<Palco onAvancar={vi.fn()} />);
    });
    digitar("Seu nome", "Ana");
    digitar("Telefone", TELEFONE);
    digitar("Rua", "Rua X");
  digitar("Número", "10");
    digitar("CEP", "90000000");

    expect(calculando()).toBeInTheDocument();

    // Apagou antes do debounce: não há mais o que calcular. Deixar o aviso
    // girando é a tela mentindo que está trabalhando.
    digitar("CEP", "9000000");

    expect(calculando()).toBeNull();
    expect(avancar()).toBeDisabled();
  });

  it("apagar um dígito do CEP tira a taxa da tela em vez de deixar a antiga", async () => {
    await preencherAteTaxa();
    expect(screen.getByText("R$ 7,50")).toBeInTheDocument();

    digitar("CEP", "9000000");

    // O endereço não está mais completo: exibir a taxa do CEP anterior é a
    // tela cobrando por um endereço que já não é o que está no formulário.
    expect(screen.queryByText("R$ 7,50")).toBeNull();
    expect(screen.queryByText(/Taxa de entrega/)).toBeNull();
  });

  it("a taxa nem é pedida enquanto o CEP está incompleto", async () => {
    await act(async () => {
      render(<Palco onAvancar={vi.fn()} />);
    });
    digitar("CEP", "9000");
    await assentar();

    expect(mockCalcularTaxa).not.toHaveBeenCalled();
    expect(avancar()).toBeDisabled();
  });
});

// ──────────────────────────────────────────────────────────────────
// Run 6, leva 6 — o cliente tem que conseguir informar o endereço.
//
// Quatro defeitos, todos na tela mais abandonável do delivery:
//
// D16 — "Buscando endereço…" ficava preso na tela para o resto da sessão.
//   Bastava apagar um dígito do CEP enquanto o ViaCEP respondia: a limpeza
//   do efeito marcava ativo = false, a resposta voltava e caía no return
//   antes de desligar o aviso. A tela anunciava uma busca que não existia
//   mais e o cliente esperava por ela.
//
// D17 — um ViaCEP que falha condenava aquele CEP para sempre. O CEP era
//   marcado como já tentado ANTES de perguntar, então uma piscada de rede
//   virava "esse CEP não preenche nada": redigitar o mesmo CEP não tentava
//   de novo e o cliente digitava bairro e rua à mão sem saber por quê.
//
// D18 — o bairro que o cliente digitou DURANTE a busca era sobrescrito
//   pela resposta do ViaCEP. O efeito lia dados da closure, congelado no
//   instante em que a busca começou (bairro vazio), e passava por cima da
//   correção na frente do cliente.
//
// D19 — quando o cálculo da taxa não respondia (rede caída, RPC fora do
//   ar), a tela não dizia UMA palavra: sem aviso, sem taxa, e o "Ir para o
//   pagamento" desabilitado sem motivo visível. O cliente preenchia tudo e
//   ficava clicando num botão morto, sem beco de saída.
// ──────────────────────────────────────────────────────────────────

const buscando = () => screen.queryByText("Buscando endereço…");
const erroConexao = () =>
  screen.queryByText(/Não conseguimos calcular a taxa de entrega agora/);
const tentarDeNovo = () => screen.getByRole("button", { name: "Tentar de novo" });

/** Promessa que só resolve quando o teste mandar. */
function pendente() {
  let resolver;
  const promessa = new Promise((r) => {
    resolver = r;
  });
  return { promessa, resolver };
}

const VIACEP_OK = {
  data: {
    bairro: "Centro",
    logradouro: "Rua das Flores",
    cidade: "Porto Alegre",
    uf: "RS",
  },
  error: null,
};

// A cidade tem campo PRÓPRIO agora. Antes ela vinha grudada no fim do
// endereço ("Rua das Flores - Porto Alegre/RS") e o cliente apagava aquilo
// junto ao escrever o número da casa — a cidade sumia do pedido, e "Centro"
// sozinho não diz de qual cidade é.
const RUA_VIACEP = "Rua das Flores";
const CIDADE_VIACEP = "Porto Alegre/RS";

async function montar() {
  await act(async () => {
    render(<Palco onAvancar={vi.fn()} />);
  });
}

describe("CheckoutEntrega, a busca do CEP não pode mentir nem travar (Run 6, leva 6)", () => {
  it("apagar um dígito durante a busca desliga o aviso de que está buscando", async () => {
    const { promessa, resolver } = pendente();
    mockViaCep.mockReturnValue(promessa);
    await montar();

    digitar("CEP", "90000000");
    expect(buscando()).toBeInTheDocument();

    // Aqui estava o furo: a limpeza abandonava a resposta e ninguém mais
    // desligava o aviso — ele ficava na tela pelo resto da sessão.
    digitar("CEP", "9000000");
    expect(buscando()).toBeNull();

    resolver(VIACEP_OK);
    await assentar();
    expect(buscando()).toBeNull();
  });

  it("depois de interromper, redigitar o mesmo CEP busca de novo e preenche", async () => {
    const { promessa, resolver } = pendente();
    mockViaCep.mockReturnValue(promessa);
    await montar();

    digitar("CEP", "90000000");
    digitar("CEP", "9000000");
    resolver(VIACEP_OK);
    await assentar();

    // A busca abandonada não pode carimbar o CEP como resolvido: o cliente
    // ficaria sem bairro e sem rua, para sempre, por ter apagado um dígito.
    expect(campo("Bairro")).toHaveValue("");
    mockViaCep.mockResolvedValue(VIACEP_OK);

    digitar("CEP", "90000000");
    expect(buscando()).toBeInTheDocument();
    await assentar();

    expect(buscando()).toBeNull();
    expect(campo("Bairro")).toHaveValue("Centro");
    expect(campo("Rua")).toHaveValue(RUA_VIACEP);
    expect(campo("Cidade")).toHaveValue(CIDADE_VIACEP);
  });

  it("ViaCEP que falhou pode ser tentado de novo no mesmo CEP", async () => {
    mockViaCep.mockResolvedValue({ data: null, error: null });
    await montar();

    digitar("CEP", "90000000");
    await assentar();
    expect(campo("Bairro")).toHaveValue("");
    expect(mockViaCep).toHaveBeenCalledTimes(1);
    // Busca que terminou em nada ainda é busca que terminou: deixar o aviso
    // ligado é a tela dizendo que continua trabalhando.
    expect(buscando()).toBeNull();

    // Rede voltou. Redigitar o mesmo CEP é o cliente pedindo para tentar de
    // novo — e antes isso não fazia absolutamente nada.
    mockViaCep.mockResolvedValue(VIACEP_OK);
    digitar("CEP", "9000000");
    digitar("CEP", "90000000");
    await assentar();

    expect(mockViaCep).toHaveBeenCalledTimes(2);
    expect(campo("Bairro")).toHaveValue("Centro");
  });

  it("CEP que respondeu não é buscado de novo à toa", async () => {
    mockViaCep.mockResolvedValue(VIACEP_OK);
    await montar();

    digitar("CEP", "90000000");
    await assentar();
    expect(mockViaCep).toHaveBeenCalledTimes(1);

    digitar("Bairro", "Outro");
    digitar("Seu nome", "Ana");
    await assentar();

    expect(mockViaCep).toHaveBeenCalledTimes(1);
  });

  it("o bairro digitado durante a busca sobrevive à resposta do ViaCEP", async () => {
    const { promessa, resolver } = pendente();
    mockViaCep.mockReturnValue(promessa);
    await montar();

    digitar("CEP", "90000000");
    // O cliente não espera parado: ele digita enquanto a busca roda.
    digitar("Bairro", "Vila Nova");

    resolver(VIACEP_OK);
    await assentar();

    expect(campo("Bairro")).toHaveValue("Vila Nova");
    // A rua, que ele não digitou, o ViaCEP pode preencher.
    expect(campo("Rua")).toHaveValue(RUA_VIACEP);
    expect(campo("Cidade")).toHaveValue(CIDADE_VIACEP);
  });

  it("a rua digitada durante a busca também sobrevive", async () => {
    const { promessa, resolver } = pendente();
    mockViaCep.mockReturnValue(promessa);
    await montar();

    digitar("CEP", "90000000");
    digitar("Rua", "Av. Minha");

    resolver(VIACEP_OK);
    await assentar();

    expect(campo("Rua")).toHaveValue("Av. Minha");
    expect(campo("Bairro")).toHaveValue("Centro");
  });

  it("com os campos vazios, o ViaCEP preenche bairro e rua", async () => {
    mockViaCep.mockResolvedValue(VIACEP_OK);
    await montar();

    digitar("CEP", "90000000");
    await assentar();

    expect(campo("Bairro")).toHaveValue("Centro");
    expect(campo("Rua")).toHaveValue(RUA_VIACEP);
    expect(campo("Cidade")).toHaveValue(CIDADE_VIACEP);
  });
});

describe("CheckoutEntrega, taxa que não respondeu tem que aparecer na tela (Run 6, leva 6)", () => {
  it("falha no cálculo diz o que aconteceu em vez de deixar o botão morto", async () => {
    mockCalcularTaxa.mockResolvedValue({ data: null, error: { message: "fetch failed" } });
    await preencherAteTaxa();

    const alerta = screen.getByRole("alert");
    expect(alerta).toHaveTextContent(/Não conseguimos calcular a taxa de entrega agora/);
    expect(avancar()).toBeDisabled();
    expect(calculando()).toBeNull();
  });

  it("falha no cálculo oferece um caminho de volta, e ele funciona", async () => {
    mockCalcularTaxa.mockResolvedValue({ data: null, error: { message: "fetch failed" } });
    const onAvancar = await preencherAteTaxa();

    expect(erroConexao()).toBeInTheDocument();
    mockCalcularTaxa.mockResolvedValue({ data: { ok: true, taxa: 7.5 }, error: null });

    fireEvent.click(tentarDeNovo());
    expect(calculando()).toBeInTheDocument();
    await assentar();

    expect(erroConexao()).toBeNull();
    expect(screen.getByText("R$ 7,50")).toBeInTheDocument();
    expect(avancar()).toBeEnabled();
    fireEvent.click(avancar());
    expect(onAvancar).toHaveBeenCalled();
  });

  it("corrigir o endereço também limpa o aviso de falha, sem precisar do botão", async () => {
    mockCalcularTaxa.mockResolvedValue({ data: null, error: { message: "fetch failed" } });
    await preencherAteTaxa();
    expect(erroConexao()).toBeInTheDocument();

    mockCalcularTaxa.mockResolvedValue({ data: { ok: true, taxa: 12 }, error: null });
    digitar("Bairro", "Centro");
    await assentar();

    expect(erroConexao()).toBeNull();
    expect(screen.getByText("R$ 12,00")).toBeInTheDocument();
  });

  it("apagar o CEP tira o aviso de falha junto com a taxa", async () => {
    mockCalcularTaxa.mockResolvedValue({ data: null, error: { message: "fetch failed" } });
    await preencherAteTaxa();
    expect(erroConexao()).toBeInTheDocument();

    digitar("CEP", "9000000");

    expect(erroConexao()).toBeNull();
  });

  it("fora da área não é falha de conexão, cada aviso diz a sua verdade", async () => {
    mockCalcularTaxa.mockResolvedValue({ data: { ok: false }, error: null });
    await preencherAteTaxa();

    expect(screen.getByText(/fora da nossa área de entrega/)).toBeInTheDocument();
    expect(erroConexao()).toBeNull();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
  });

  it("endereço que o mapa não achou também não é falha de conexão", async () => {
    mockCalcularTaxa.mockResolvedValue({
      data: { ok: false, motivo: "sem_coordenada" },
      error: null,
    });
    await preencherAteTaxa();

    expect(
      screen.getByText(/Não consegui localizar esse endereço no mapa/)
    ).toBeInTheDocument();
    expect(erroConexao()).toBeNull();
  });

  it("enquanto calcula, nenhum aviso de falha aparece por baixo", async () => {
    mockCalcularTaxa.mockResolvedValue({ data: null, error: { message: "fetch failed" } });
    await preencherAteTaxa();
    expect(erroConexao()).toBeInTheDocument();

    digitar("Bairro", "Centro");

    expect(calculando()).toBeInTheDocument();
    expect(erroConexao()).toBeNull();
  });
});

describe("CheckoutEntrega, terceiro pendurado não mata o checkout (Run 6, leva 11)", () => {
  // O defeito: ViaCEP e Nominatim eram chamados com `fetch` puro, sem prazo
  // nenhum. Um socket que abre e não responde fica pendurado por minutos, e
  // no modo "taxa por distância" — o único que depende do Nominatim, um
  // serviço grátis com limite de 1 req/s — isso MATAVA o checkout: a tela
  // ficava em "Calculando a taxa de entrega…" para sempre, o "Ir para o
  // pagamento" nunca liberava e o "Tentar de novo" nem aparecia, porque os
  // dois só existem depois de a busca TERMINAR. O cliente só saía dali
  // recarregando a página, no meio da compra.
  const fetchOriginal = globalThis.fetch;

  function erroDeAbort() {
    const e = new Error("The operation was aborted.");
    e.name = "AbortError";
    return e;
  }

  beforeEach(async () => {
    // Aqui as buscas são as DE VERDADE — o que está sob teste é o prazo
    // delas. Só o `fetch` vira dublê, pendurado como terceiro fora do ar.
    const real = await vi.importActual("@/features/delivery/delivery");
    mockViaCep.mockImplementation((...args) => real.buscarEnderecoViaCep(...args));
    // A escada de verdade, com o prazo dela — é isso que está sob teste.
    mockGeocodificar.mockImplementation((...args) => real.localizarEndereco(...args));
    globalThis.fetch = vi.fn((_url, opcoes) => {
      if (opcoes?.signal?.aborted) return Promise.reject(erroDeAbort());
      return new Promise((_resolver, rejeitar) => {
        opcoes?.signal?.addEventListener("abort", () => rejeitar(erroDeAbort()));
      });
    });
    // Modo por distância: o servidor pede a coordenada do endereço.
    mockCalcularTaxa.mockResolvedValue({
      data: { ok: false, motivo: "sem_coordenada" },
      error: null,
    });
  });

  afterEach(() => {
    globalThis.fetch = fetchOriginal;
    // mockClear não apaga implementação — sem o reset, a geocodificação de
    // verdade vazaria para os testes seguintes.
    mockViaCep.mockReset();
    mockGeocodificar.mockReset();
  });

  it("mapa que não responde não deixa a tela em 'Calculando…' para sempre", async () => {
    await preencherAteTaxa();

    // A geocodificação está correndo: é certo que a tela diga que está
    // calculando e segure o avanço enquanto isso.
    expect(calculando()).toBeInTheDocument();
    expect(avancar()).toBeDisabled();

    await assentar(9000);

    // Sem prazo, nada daqui para baixo acontecia: a tela ficava calculando
    // pelo resto da sessão, com o botão morto e sem uma palavra de aviso.
    expect(calculando()).toBeNull();
    expect(
      screen.getByText(/Não consegui localizar esse endereço no mapa/)
    ).toBeInTheDocument();
  });

  it("busca de CEP que não responde não deixa 'Buscando endereço…' colado na tela", async () => {
    await preencherAteTaxa();

    expect(screen.getByText("Buscando endereço…")).toBeInTheDocument();

    await assentar(9000);

    expect(screen.queryByText("Buscando endereço…")).toBeNull();
    // E o CEP não fica marcado como resolvido: redigitar tenta de novo.
    expect(campo("Bairro")).toHaveValue("");
  });
});

// ══════════════════════════════════════════════════════════════════
// Retirada no local — o caminho que não passa por endereço nenhum.
//
// Antes só existia entrega: quem queria buscar no balcão precisava
// inventar um endereço para conseguir passar desta tela, e ainda pagava
// taxa por uma corrida que ninguém ia fazer.
// ══════════════════════════════════════════════════════════════════
describe("CheckoutEntrega — retirar no local", () => {
  const ENDERECO_LOJA = "Rua da Praia, 100 — Centro";

  const escolherRetirada = () =>
    fireEvent.click(screen.getByRole("button", { name: /Retirar no local/ }));

  async function montar(props = {}) {
    await act(async () => {
      render(
        <Palco
          onAvancar={vi.fn()}
          permiteRetirada
          enderecoRetirada={ENDERECO_LOJA}
          {...props}
        />,
      );
    });
  }

  it("a escolha só aparece quando o estabelecimento aceita retirada", async () => {
    await act(async () => {
      render(<Palco onAvancar={vi.fn()} />);
    });

    expect(screen.queryByRole("button", { name: /Retirar no local/ })).toBeNull();
    expect(screen.getByLabelText(/^CEP/)).toBeInTheDocument();
  });

  it("escolhendo retirada, some tudo que é de endereço e aparece onde buscar", async () => {
    await montar();
    escolherRetirada();

    // O que a pessoa NÃO precisa mais responder — pedir isso era o que
    // fazia ela inventar um endereço só para conseguir avançar.
    expect(screen.queryByLabelText(/^CEP/)).toBeNull();
    expect(screen.queryByLabelText("Bairro")).toBeNull();
    expect(screen.queryByLabelText("Rua")).toBeNull();
    // E o que ela precisa saber.
    expect(screen.getByText(ENDERECO_LOJA)).toBeInTheDocument();
    expect(screen.getByText(/Sem taxa de entrega/)).toBeInTheDocument();
  });

  it("na retirada, o nome basta para avançar — não há endereço nem taxa", async () => {
    await montar();
    escolherRetirada();

    expect(avancar()).toBeDisabled();
    digitar("Seu nome", "Ana");
    digitar("Telefone", TELEFONE);

    expect(avancar()).toBeEnabled();
    // Nenhuma taxa foi pedida ao servidor: ninguém sai para entregar.
    expect(mockCalcularTaxa).not.toHaveBeenCalled();
  });

  it("trocar para retirada zera a taxa que a entrega já tinha calculado", async () => {
    const patches = [];
    await montar({ aoMudar: (p) => patches.push(p) });
    digitar("Seu nome", "Ana");
    digitar("Telefone", TELEFONE);
    digitar("Rua", "Rua X");
  digitar("Número", "10");
    digitar("CEP", "90000000");
    await assentar();

    escolherRetirada();

    // Sem isso o cliente pagaria os R$ 7,50 de uma entrega que ele mesmo
    // cancelou ao dizer que vai buscar.
    expect(patches.at(-1)).toEqual({ tipo: "retirada", taxa: 0, lat: null, lng: null });
  });

  it("loja sem área de entrega cadastrada: diz isso, e oferece a retirada", async () => {
    mockCalcularTaxa.mockResolvedValue({ data: { ok: false, motivo: "sem_area" }, error: null });
    await montar();
    digitar("Seu nome", "Ana");
    digitar("Telefone", TELEFONE);
    digitar("Rua", "Rua X");
  digitar("Número", "10");
    digitar("CEP", "90000000");
    await assentar();

    // O recado é sobre o cadastro da LOJA, não sobre o CEP do cliente —
    // era essa confusão que fazia o campo de CEP parecer quebrado.
    expect(screen.getByText(/ainda não configurou as áreas de entrega/)).toBeInTheDocument();
    expect(screen.queryByText(/fora da nossa área de entrega/)).toBeNull();
    // Rodada 292 (g26 do QA): a frase vinha com um espaço antes da vírgula.
    expect(screen.getByText(/ainda não configurou as áreas de entrega/).textContent).toBe(
      "Este estabelecimento ainda não configurou as áreas de entrega, por enquanto dá para retirar no local."
    );

    // E o beco tem saída: o próprio aviso leva ao caminho que funciona.
    fireEvent.click(screen.getByRole("button", { name: "Retirar no local" }));
    expect(screen.getByText(ENDERECO_LOJA)).toBeInTheDocument();
    expect(avancar()).toBeEnabled();
  });

  it("sem retirada disponível, 'sem área' explica e manda falar com a loja", async () => {
    mockCalcularTaxa.mockResolvedValue({ data: { ok: false, motivo: "sem_area" }, error: null });
    await act(async () => {
      render(<Palco onAvancar={vi.fn()} />);
    });
    digitar("Seu nome", "Ana");
    digitar("Telefone", TELEFONE);
    digitar("Rua", "Rua X");
  digitar("Número", "10");
    digitar("CEP", "90000000");
    await assentar();

    expect(screen.getByText(/Fale com ele para combinar a entrega/)).toBeInTheDocument();
    expect(screen.getByText(/ainda não configurou as áreas de entrega/).textContent).toBe(
      "Este estabelecimento ainda não configurou as áreas de entrega. Fale com ele para combinar a entrega."
    );
    expect(avancar()).toBeDisabled();
  });
});

// ══════════════════════════════════════════════════════════════════
// Pedir sem saber o CEP.
//
// A tela só liberava o avanço com 8 dígitos de CEP, e a taxa só era
// pedida depois deles. Só que a faixa por BAIRRO — a que a maioria dos
// estabelecimentos cadastra — nunca precisou de CEP nenhum. Quem não
// sabe o próprio CEP (e é muita gente) não conseguia pedir, mesmo com o
// bairro atendido.
// ══════════════════════════════════════════════════════════════════
describe("CheckoutEntrega — o CEP é opcional", () => {
  it("o rótulo diz que é opcional e a tela ensina a saída", async () => {
    await act(async () => {
      render(<Palco onAvancar={vi.fn()} />);
    });

    expect(screen.getByLabelText(/^CEP/).labels[0]).toHaveTextContent("(opcional)");
    expect(screen.getByText(/Não sabe\? Preencha a cidade e o bairro/)).toBeInTheDocument();
  });

  it("com cidade e bairro, a taxa é calculada e o pedido avança sem CEP", async () => {
    const onAvancar = vi.fn();
    await act(async () => {
      render(<Palco onAvancar={onAvancar} />);
    });

    digitar("Seu nome", "Ana");
    digitar("Telefone", TELEFONE);
    digitar("Cidade", "Porto Alegre/RS");
    digitar("Bairro", "Centro");
    digitar("Rua", "Rua X");
  digitar("Número", "10");
    await assentar();

    // O servidor recebe o CEP vazio e resolve pela faixa de bairro.
    expect(mockCalcularTaxa).toHaveBeenCalledWith(SLUG, "", "Centro");
    expect(screen.getByText("R$ 7,50")).toBeInTheDocument();
    expect(avancar()).toBeEnabled();

    fireEvent.click(avancar());
    expect(onAvancar).toHaveBeenCalled();
  });

  it("sem CEP e sem bairro não há o que perguntar — nada de 'calculando' girando à toa", async () => {
    await act(async () => {
      render(<Palco onAvancar={vi.fn()} />);
    });

    digitar("Seu nome", "Ana");
    digitar("Telefone", TELEFONE);
    digitar("Rua", "Rua X");
  digitar("Número", "10");
    await assentar();

    expect(mockCalcularTaxa).not.toHaveBeenCalled();
    expect(calculando()).toBeNull();
    expect(avancar()).toBeDisabled();
  });

  it("bairro fora da área continua barrando — opcional não é 'passa qualquer um'", async () => {
    mockCalcularTaxa.mockResolvedValue({ data: { ok: false, motivo: "fora_area" }, error: null });
    await act(async () => {
      render(<Palco onAvancar={vi.fn()} />);
    });

    digitar("Seu nome", "Ana");
    digitar("Telefone", TELEFONE);
    digitar("Bairro", "Outra Cidade");
    digitar("Rua", "Rua X");
  digitar("Número", "10");
    await assentar();

    expect(screen.getByText(/fora da nossa área de entrega/)).toBeInTheDocument();
    expect(avancar()).toBeDisabled();
  });
});

// ══════════════════════════════════════════════════════════════════
// Telefone obrigatório.
//
// Ele era opcional, e é o ÚNICO caminho do estabelecimento até o cliente
// depois que o pedido entra: o entregador não acha o endereço, um item
// acabou, a campainha não toca. Sem ele o pedido vira um bilhete sem
// remetente — e o botão de WhatsApp no painel de quem despacha fica
// inerte, porque não há número para abrir.
// ══════════════════════════════════════════════════════════════════
describe("CheckoutEntrega — o telefone virou obrigatório", () => {
  it("o rótulo não promete mais que é opcional", async () => {
    await act(async () => {
      render(<Palco onAvancar={vi.fn()} />);
    });

    expect(campo("Telefone").labels[0]).toHaveTextContent(/^Telefone$/);
  });

  it("sem telefone, o pedido não avança nem com todo o resto pronto", async () => {
    const onAvancar = vi.fn();
    await act(async () => {
      render(<Palco onAvancar={onAvancar} />);
    });
    digitar("Seu nome", "Ana");
    digitar("Rua", "Rua X");
  digitar("Número", "10");
    digitar("CEP", "90000000");
    await assentar();

    // A taxa está resolvida — o que falta é só o telefone.
    expect(screen.getByText("R$ 7,50")).toBeInTheDocument();
    expect(avancar()).toBeDisabled();
    fireEvent.click(avancar());
    expect(onAvancar).not.toHaveBeenCalled();
  });

  it("número quebrado não passa por ser 'preenchido'", async () => {
    await preencherAteTaxa();

    // Um telefone que ninguém consegue discar é pior que campo vazio: dá
    // a impressão de que há como falar com o cliente.
    digitar("Telefone", "1234");

    expect(avancar()).toBeDisabled();
  });

  it("celular sem o 9 e DDD inexistente também não passam", async () => {
    await preencherAteTaxa();

    digitar("Telefone", "11812345678"); // celular de 11 dígitos sem o 9
    expect(avancar()).toBeDisabled();

    digitar("Telefone", "09912345678"); // DDD que não existe
    expect(avancar()).toBeDisabled();
  });

  it("telefone fixo é aceito — nem todo cliente tem celular", async () => {
    await preencherAteTaxa();

    digitar("Telefone", "1132145678");

    expect(avancar()).toBeEnabled();
  });

  it("a máscara se fecha sozinha enquanto a pessoa digita", async () => {
    await act(async () => {
      render(<Palco onAvancar={vi.fn()} />);
    });

    digitar("Telefone", "11912345678");

    expect(campo("Telefone")).toHaveValue("(11) 91234-5678");
  });

  it("o aviso só aparece depois que a pessoa sai do campo", async () => {
    await act(async () => {
      render(<Palco onAvancar={vi.fn()} />);
    });

    // Cobrar "número inválido" no segundo dígito é brigar com quem ainda
    // está escrevendo.
    digitar("Telefone", "119");
    expect(screen.queryByText(/Confira o telefone/)).toBeNull();

    fireEvent.blur(campo("Telefone"));
    expect(screen.getByText(/Confira o telefone/)).toBeInTheDocument();

    // E some assim que o número fica bom, sem precisar sair do campo de novo.
    digitar("Telefone", "11912345678");
    expect(screen.queryByText(/Confira o telefone/)).toBeNull();
  });

  it("na retirada o telefone continua obrigatório — é como se avisa que ficou pronto", async () => {
    await act(async () => {
      render(<Palco onAvancar={vi.fn()} permiteRetirada enderecoRetirada="Rua da Praia, 100" />);
    });
    fireEvent.click(screen.getByRole("button", { name: /Retirar no local/ }));
    digitar("Seu nome", "Ana");

    expect(avancar()).toBeDisabled();

    digitar("Telefone", TELEFONE);
    expect(avancar()).toBeEnabled();
  });
});

// ══════════════════════════════════════════════════════════════════
// Data de nascimento em três campos, e rua separada do número.
//
// O <input type="date"> abria o calendário no mês ATUAL: para nascer em
// 1962 a pessoa recuava centenas de meses, ou caçava o seletor de ano
// escondido no cabeçalho do popup nativo. E a caixa vinha com
// "dd/mm/aaaa" dentro, que parece campo já preenchido.
//
// O endereço numa linha só era a outra armadilha: o número ia colado no
// fim da rua e sumia junto toda vez que alguém voltava para corrigir a
// grafia — e endereço sem número é a entrega que não se acha.
// ══════════════════════════════════════════════════════════════════
describe("CheckoutEntrega — data de nascimento em três campos", () => {
  const abrir = async (aoMudar = vi.fn()) => {
    await act(async () => {
      render(<Palco onAvancar={vi.fn()} aoMudar={aoMudar} />);
    });
    return aoMudar;
  };

  it("tem dia, mês e ano — não um calendário para navegar", async () => {
    await abrir();
    expect(screen.getByLabelText("Dia")).toBeInTheDocument();
    expect(screen.getByLabelText("Mês")).toBeInTheDocument();
    expect(screen.getByLabelText("Ano")).toBeInTheDocument();
    // O campo de data nativo saiu de cena junto com o calendário dele.
    expect(document.querySelector('input[type="date"]')).toBeNull();
  });

  it("nenhum campo tem placeholder — a caixa vazia fica vazia", async () => {
    // "dd/mm/aaaa" dentro da caixa parece texto já digitado, e foi o que
    // o dono pediu para tirar. Quem diz o que vai ali é o rótulo em cima.
    await abrir();
    for (const rotulo of ["Dia", "Ano"]) {
      expect(screen.getByLabelText(rotulo)).not.toHaveAttribute("placeholder");
    }
  });

  it("o mês é lista de nomes — acaba a dúvida entre dia e mês", async () => {
    await abrir();
    expect(screen.getByLabelText("Mês").tagName).toBe("SELECT");
    expect(screen.getByRole("option", { name: "Janeiro" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Dezembro" })).toBeInTheDocument();
  });

  it("os três preenchidos sobem a data pronta para o banco", async () => {
    const aoMudar = await abrir();
    fireEvent.change(screen.getByLabelText("Dia"), { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText("Mês"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Ano"), { target: { value: "1962" } });

    expect(aoMudar).toHaveBeenLastCalledWith({ dataNascimento: "1962-01-07" });
  });

  it("digitação pela metade não vira data pela metade", async () => {
    // "07/1/" é um passo NORMAL de quem está digitando. Subir isso faria o
    // pedido carregar lixo no lugar de um campo que é opcional.
    const aoMudar = await abrir();
    fireEvent.change(screen.getByLabelText("Dia"), { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText("Mês"), { target: { value: "1" } });

    expect(aoMudar).toHaveBeenLastCalledWith({ dataNascimento: "" });
  });

  it("o ano aceita quatro dígitos de uma vez — é o ponto de tudo isso", async () => {
    const aoMudar = await abrir();
    fireEvent.change(screen.getByLabelText("Dia"), { target: { value: "31" } });
    fireEvent.change(screen.getByLabelText("Mês"), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText("Ano"), { target: { value: "1945" } });

    expect(aoMudar).toHaveBeenLastCalledWith({ dataNascimento: "1945-12-31" });
  });

  it("letra digitada no dia ou no ano simplesmente não entra", async () => {
    await abrir();
    fireEvent.change(screen.getByLabelText("Ano"), { target: { value: "19a6b2" } });
    expect(screen.getByLabelText("Ano")).toHaveValue("1962");
  });

  it("data impossível avisa, mas não trava o pedido", async () => {
    // 31 de fevereiro. O campo é opcional: o certo é dizer que aquilo não
    // vai ser aproveitado, não impedir a pessoa de comprar.
    await abrir();
    fireEvent.change(screen.getByLabelText("Dia"), { target: { value: "31" } });
    fireEvent.change(screen.getByLabelText("Mês"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Ano"), { target: { value: "1990" } });

    expect(screen.getByText(/Confira a data/)).toBeInTheDocument();

    digitar("Seu nome", "Ana");
    digitar("Telefone", TELEFONE);
    digitar("Rua", "Rua X");
    digitar("CEP", "90000000");
    await assentar();
    expect(avancar()).toBeEnabled();
  });

  it("não acusa erro no meio da digitação", async () => {
    await abrir();
    fireEvent.change(screen.getByLabelText("Dia"), { target: { value: "31" } });
    fireEvent.change(screen.getByLabelText("Mês"), { target: { value: "2" } });
    // Ano ainda em branco: a data não está completa, não há o que conferir.
    expect(screen.queryByText(/Confira a data/)).toBeNull();
  });
});

describe("CheckoutEntrega — rua e número separados", () => {
  it("são dois campos, não um", async () => {
    await act(async () => {
      render(<Palco onAvancar={vi.fn()} />);
    });
    expect(screen.getByLabelText("Rua")).toBeInTheDocument();
    expect(screen.getByLabelText("Número")).toBeInTheDocument();
  });

  it("a rua basta para avançar — estrada sem número também recebe entrega", async () => {
    const onAvancar = vi.fn();
    await act(async () => {
      render(<Palco onAvancar={onAvancar} />);
    });
    digitar("Seu nome", "Ana");
    digitar("Telefone", TELEFONE);
    digitar("Rua", "Estrada do Mato");
    digitar("CEP", "90000000");
    await assentar();

    expect(avancar()).toBeEnabled();
  });

  it("sem rua não avança, mesmo com número", async () => {
    await act(async () => {
      render(<Palco onAvancar={vi.fn()} />);
    });
    digitar("Seu nome", "Ana");
    digitar("Telefone", TELEFONE);
    digitar("Número", "100");
    digitar("CEP", "90000000");
    await assentar();

    expect(avancar()).toBeDisabled();
  });

  it("o ViaCEP preenche a rua e não encosta no número", async () => {
    mockViaCep.mockResolvedValue(VIACEP_OK);
    await act(async () => {
      render(<Palco onAvancar={vi.fn()} />);
    });
    digitar("Número", "250");
    digitar("CEP", "90000000");
    await assentar();

    expect(campo("Rua")).toHaveValue(RUA_VIACEP);
    // O número é do cliente. O ViaCEP nunca soube dele e não pode apagá-lo.
    expect(campo("Número")).toHaveValue("250");
  });

  it("o mapa recebe a rua e o número juntos", async () => {
    // A separação é da TELA. Para o Nominatim, endereço continua sendo uma
    // linha só — e a escada já sabe tirar o número quando ele atrapalha.
    mockCalcularTaxa.mockResolvedValue({ data: { ok: false, motivo: "sem_coordenada" }, error: null });
    await act(async () => {
      render(<Palco onAvancar={vi.fn()} />);
    });
    digitar("Rua", "Rua das Flores");
    digitar("Número", "100");
    digitar("Bairro", "Centro");
    await assentar();

    expect(mockGeocodificar).toHaveBeenCalledWith(
      expect.objectContaining({ endereco: "Rua das Flores, 100" })
    );
  });
});

// ──────────────────────────────────────────────────────────────────
// Rodada do delivery de 18/12/2026, item 6 — CEP novo troca o endereço.
//
// A resposta do ViaCEP só preenchia campo VAZIO. O formulário já abre com
// o endereço do último pedido, então trocar o CEP não trocava mais nada: o
// pedido saía com o CEP do trabalho, a rua de casa e a taxa do bairro de
// casa. Agora o CEP novo manda, e só fica o que a pessoa digitou depois de
// trocar o CEP.
// ──────────────────────────────────────────────────────────────────

const LEMBRADO = {
  ...ENTREGA_INICIAL,
  nome: "Ana",
  telefone: TELEFONE,
  cep: "90010000",
  cidade: "Porto Alegre/RS",
  bairro: "Centro",
  rua: "Rua dos Andradas",
  numero: "1001",
  complemento: "Ap 3",
};

const VIACEP_TRABALHO = {
  data: {
    bairro: "Jardim Botânico",
    logradouro: "Avenida Bento Gonçalves",
    cidade: "Porto Alegre",
    uf: "RS",
  },
  error: null,
};

function PalcoLembrado({ inicial = LEMBRADO }) {
  const [dados, setDados] = useState(inicial);
  return (
    <CheckoutEntrega
      slug={SLUG}
      dados={dados}
      onMudar={(patch) => setDados((d) => ({ ...d, ...patch }))}
      onVoltar={() => {}}
      onAvancar={() => {}}
    />
  );
}

async function montarLembrado(inicial) {
  await act(async () => {
    render(<PalcoLembrado inicial={inicial} />);
  });
}

describe("CheckoutEntrega, CEP novo troca o endereço (rodada do delivery, item 6)", () => {
  it("reabrir com o endereço lembrado não troca nada", async () => {
    // O ViaCEP escreve diferente do que a pessoa guardou: reabrir o
    // formulário não pode trocar o bairro (e a taxa) por conta própria.
    mockViaCep.mockResolvedValue({
      data: { bairro: "Centro Histórico", logradouro: "Rua dos Andradas", cidade: "Porto Alegre", uf: "RS" },
      error: null,
    });
    await montarLembrado();
    await assentar();

    expect(campo("Bairro")).toHaveValue("Centro");
    expect(campo("Rua")).toHaveValue("Rua dos Andradas");
    expect(campo("Número")).toHaveValue("1001");
  });

  it("trocar o CEP traz cidade, bairro e rua do CEP novo e tira o número da rua velha", async () => {
    mockViaCep.mockResolvedValue(VIACEP_TRABALHO);
    await montarLembrado();
    await assentar();

    digitar("CEP", "91530000");
    await assentar();

    expect(campo("Bairro")).toHaveValue("Jardim Botânico");
    expect(campo("Rua")).toHaveValue("Avenida Bento Gonçalves");
    expect(campo("Cidade")).toHaveValue("Porto Alegre/RS");
    // O número e o complemento eram da Rua dos Andradas.
    expect(campo("Número")).toHaveValue("");
    expect(screen.getByLabelText(/^Complemento/)).toHaveValue("");
  });

  it("a taxa é calculada com o bairro do CEP novo", async () => {
    mockViaCep.mockResolvedValue(VIACEP_TRABALHO);
    await montarLembrado();
    await assentar();

    digitar("CEP", "91530000");
    await assentar();
    // O bairro novo chega depois do primeiro disparo do debounce: a taxa é
    // pedida de novo com ele, e é essa que vale.
    await assentar();

    expect(mockCalcularTaxa).toHaveBeenLastCalledWith(SLUG, "91530000", "Jardim Botânico");
    expect(screen.getByText("R$ 7,50")).toBeInTheDocument();
  });

  it("o que a pessoa digita depois de trocar o CEP continua valendo", async () => {
    await montarLembrado();
    await assentar();

    const { promessa, resolver } = pendente();
    mockViaCep.mockReturnValue(promessa);
    digitar("CEP", "91530000");
    // Enquanto o ViaCEP responde, ela corrige o bairro e já põe o número.
    digitar("Bairro", "Partenon");
    digitar("Número", "500");

    resolver(VIACEP_TRABALHO);
    await assentar();

    expect(campo("Bairro")).toHaveValue("Partenon");
    expect(campo("Número")).toHaveValue("500");
    // O que ela não tocou vem do CEP novo.
    expect(campo("Rua")).toHaveValue("Avenida Bento Gonçalves");
  });

  it("CEP geral de outra cidade limpa a rua e o bairro da cidade antiga", async () => {
    mockViaCep.mockResolvedValue({
      data: { bairro: "", logradouro: "", cidade: "Gramado", uf: "RS" },
      error: null,
    });
    await montarLembrado();
    await assentar();

    digitar("CEP", "95670000");
    await assentar();

    expect(campo("Cidade")).toHaveValue("Gramado/RS");
    expect(campo("Bairro")).toHaveValue("");
    expect(campo("Rua")).toHaveValue("");
    expect(campo("Número")).toHaveValue("");
  });
});
