// @vitest-environment jsdom
//
// A identidade anônima do aparelho — o que substitui o cadastro na vitrine.
//
// O que este arquivo protege:
//  1. Que o id seja um UUID de verdade. Ele é PORTADOR DE SEGREDO: quem
//     tiver o valor vê aqueles pedidos. Um id curto, sequencial ou
//     previsível transformaria "acompanhar meu pedido" em "ler o pedido
//     dos outros".
//  2. Que ele seja o MESMO entre visitas — é isso que faz o histórico
//     existir "só de voltar na página".
//  3. Que armazenamento bloqueado (aba anônima estrita, política
//     corporativa) não derrube a compra. Histórico é conveniência;
//     travar a venda por causa dele seria trocar o essencial pelo extra.
//  4. Que o que fica guardado do formulário sejam só os campos previstos
//     — nunca a taxa, nunca coordenada.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  chaveDoDispositivo,
  ehUuid,
  entregaLembrada,
  entregaLembravel,
  esquecerDispositivo,
  idDoDispositivo,
  lembrarEntrega,
} from "./deliveryDispositivo";

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("ehUuid", () => {
  it("aceita só a forma canônica", () => {
    expect(ehUuid("3f2504e0-4f89-41d3-9a0c-0305e82c3301")).toBe(true);
    expect(ehUuid("3F2504E0-4F89-41D3-9A0C-0305E82C3301")).toBe(true);
  });

  it("recusa o que não é UUID — é isso que impede um id fraco de virar segredo", () => {
    expect(ehUuid("abc")).toBe(false);
    expect(ehUuid("3f2504e04f8941d39a0c0305e82c3301")).toBe(false); // sem hífens
    expect(ehUuid("")).toBe(false);
    expect(ehUuid(null)).toBe(false);
    expect(ehUuid(123)).toBe(false);
  });
});

describe("idDoDispositivo", () => {
  it("cria um UUID na primeira visita e devolve o MESMO nas seguintes", () => {
    const primeiro = idDoDispositivo("loja-a");

    expect(ehUuid(primeiro)).toBe(true);
    // Sem isto o histórico começaria vazio a cada abertura da página, que é
    // exatamente o que esta identidade existe para evitar.
    expect(idDoDispositivo("loja-a")).toBe(primeiro);
  });

  it("valor estragado no armazenamento é substituído, não fica travando para sempre", () => {
    localStorage.setItem("kora.delivery.dispositivo:loja-a", "isso-não-é-uuid");

    const id = idDoDispositivo("loja-a");

    expect(ehUuid(id)).toBe(true);
    expect(localStorage.getItem("kora.delivery.dispositivo:loja-a")).toBe(id);
  });

  it("sem crypto.randomUUID (Safari antigo), ainda sai um UUID v4 válido", () => {
    // A mesma armadilha que já derrubou o botão "Adicionar" da sacola: a
    // função não existe em contexto inseguro nem no iPhone anterior ao 15.4.
    vi.spyOn(globalThis.crypto, "randomUUID").mockImplementation(() => {
      throw new TypeError("não existe aqui");
    });
    // O spy acima lança se for chamado; o caminho reserva não deve chamá-lo.
    globalThis.crypto.randomUUID = undefined;

    const id = idDoDispositivo("loja-a");

    expect(ehUuid(id)).toBe(true);
    expect(id[14]).toBe("4"); // versão 4
    expect(["8", "9", "a", "b"]).toContain(id[19].toLowerCase()); // variante RFC 4122
  });

  it("armazenamento bloqueado não lança — a venda não pode parar por causa do histórico", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("acesso negado");
    });

    const id = idDoDispositivo("loja-a");

    expect(ehUuid(id)).toBe(true);
  });
});

describe("esquecerDispositivo", () => {
  it("apaga a identidade E os dados guardados — a saída de quem pediu no celular alheio", () => {
    const antigo = idDoDispositivo("loja-a");
    lembrarEntrega({ nome: "Ana", endereco: "Rua X, 10" });

    esquecerDispositivo();

    expect(entregaLembrada()).toEqual({});
    // Um id novo entra no lugar: o próximo pedido volta a ter acompanhamento.
    expect(idDoDispositivo("loja-a")).not.toBe(antigo);
  });

  it("vale para todas as lojas e leva junto o id antigo, que senão voltaria como valor inicial", () => {
    const antigo = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
    localStorage.setItem("kora.delivery.dispositivo", antigo);
    const idA = idDoDispositivo("loja-a");
    const idB = idDoDispositivo("loja-b");
    localStorage.setItem("outra.coisa", "fica");

    esquecerDispositivo();

    expect(localStorage.getItem("kora.delivery.dispositivo")).toBeNull();
    expect(localStorage.getItem("kora.delivery.dispositivo:loja-a")).toBeNull();
    expect(localStorage.getItem("kora.delivery.dispositivo:loja-b")).toBeNull();
    expect(localStorage.getItem("outra.coisa")).toBe("fica");
    expect(idDoDispositivo("loja-a")).not.toBe(idA);
    expect(idDoDispositivo("loja-b")).not.toBe(idB);
    expect(idDoDispositivo("loja-a")).not.toBe(antigo);
  });
});

// Teste de intrusão (frente de isolamento): "Funcionário de um
// estabelecimento lê os pedidos que o mesmo cliente fez em outro". Com uma
// chave só, o mesmo navegador mandava o mesmo id a todas as lojas servidas
// na mesma origem, e o funcionário que via o id no pedido da própria loja
// lia com ele os pedidos do cliente na concorrente.
describe("um id por estabelecimento", () => {
  it("lojas diferentes recebem ids diferentes no mesmo navegador", () => {
    const idA = idDoDispositivo("loja-a");
    const idB = idDoDispositivo("loja-b");

    expect(ehUuid(idA)).toBe(true);
    expect(ehUuid(idB)).toBe(true);
    expect(idA).not.toBe(idB);
    expect(localStorage.getItem("kora.delivery.dispositivo:loja-a")).toBe(idA);
    expect(localStorage.getItem("kora.delivery.dispositivo:loja-b")).toBe(idB);
    // Ninguém grava mais na chave única.
    expect(localStorage.getItem("kora.delivery.dispositivo")).toBeNull();
  });

  it("quem já tinha o id antigo começa com ele, e o histórico de Meus pedidos continua", () => {
    const antigo = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
    localStorage.setItem("kora.delivery.dispositivo", antigo);

    expect(idDoDispositivo("loja-a")).toBe(antigo);
    expect(localStorage.getItem("kora.delivery.dispositivo:loja-a")).toBe(antigo);
    // O valor da loja manda daqui em diante, mesmo que a chave antiga mude.
    localStorage.setItem("kora.delivery.dispositivo", "9b2d1f3e-1111-4222-8333-444455556666");
    expect(idDoDispositivo("loja-a")).toBe(antigo);
  });

  it("id antigo estragado não é herdado", () => {
    localStorage.setItem("kora.delivery.dispositivo", "isso-não-é-uuid");

    const id = idDoDispositivo("loja-a");

    expect(ehUuid(id)).toBe(true);
    expect(id).not.toBe("isso-não-é-uuid");
  });

  it("a chave é a mesma para o slug em qualquer caixa ou com espaço", () => {
    expect(chaveDoDispositivo("Loja-A ")).toBe("kora.delivery.dispositivo:loja-a");
    expect(chaveDoDispositivo("loja-a")).toBe(chaveDoDispositivo("LOJA-A"));
  });
});

describe("os dados de entrega lembrados", () => {
  it("guarda só os campos previstos — nunca a taxa nem a coordenada", () => {
    const guardado = entregaLembravel({
      nome: "Ana",
      telefone: "51999",
      cep: "90000000",
      cidade: "Porto Alegre/RS",
      bairro: "Centro",
      endereco: "Rua X, 10",
      complemento: "ap 3",
      // O que NÃO pode sobreviver: a taxa é a resposta do servidor para um
      // endereço num momento, e reaproveitá-la mostraria o preço de ontem.
      taxa: 7.5,
      lat: -30,
      lng: -51,
      tipo: "retirada",
    });

    expect(guardado).toEqual({
      nome: "Ana",
      telefone: "51999",
      cep: "90000000",
      cidade: "Porto Alegre/RS",
      bairro: "Centro",
      endereco: "Rua X, 10",
      complemento: "ap 3",
    });
  });

  it("campo em branco não é lembrado (não vira string vazia no formulário)", () => {
    expect(entregaLembravel({ nome: "  Ana  ", bairro: "   ", cep: "" })).toEqual({ nome: "Ana" });
  });

  it("o que foi guardado volta na visita seguinte", () => {
    lembrarEntrega({ nome: "Ana", cidade: "Porto Alegre/RS", bairro: "Centro", taxa: 7.5 });

    expect(entregaLembrada()).toEqual({
      nome: "Ana",
      cidade: "Porto Alegre/RS",
      bairro: "Centro",
    });
  });

  it("armazenamento vazio ou corrompido devolve objeto vazio, não quebra o formulário", () => {
    expect(entregaLembrada()).toEqual({});
    localStorage.setItem("kora.delivery.entrega", "{isso não é json");
    expect(entregaLembrada()).toEqual({});
  });

  it("formulário sem nada digitado não grava lixo", () => {
    lembrarEntrega({ nome: "  ", taxa: 10 });
    expect(localStorage.getItem("kora.delivery.entrega")).toBeNull();
  });
});
