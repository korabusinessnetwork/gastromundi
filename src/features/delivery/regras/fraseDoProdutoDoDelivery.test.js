// Ajuste da integração da rodada 298: o Salvar do produto do delivery mostrava
// o texto cru do banco ou do navegador ("Failed to fetch", "new row violates
// row-level security policy") e, no produto novo sem resposta, deixava tentar
// de novo como se nada tivesse sido gravado. A etapa do cadastro usa a frase do
// Cadastro de Produtos (rodada 300); as outras dizem o que já ficou gravado.
import { describe, it, expect } from "vitest";
import { fraseDoSalvarDoProduto } from "./fraseDoProdutoDoDelivery";
import { ACESSO_PODE_TER_MUDADO, ACESSO_MUDOU_SAIA_E_ENTRE, BLOQUEADO_PELA_MENSALIDADE } from "@/features/cardapio/regras/recusaDeAcesso";

const SEM_REDE = { message: "TypeError: Failed to fetch" };
const RECUSA = { code: "42501", message: 'new row violates row-level security policy for table "products"' };
const DO_STORAGE_RECUSA = { name: "StorageApiError", message: "new row violates row-level security policy", status: 403 };
const DO_BANCO = { code: "23503", message: 'insert or update on table "produto_delivery" violates foreign key constraint' };
const MENSALIDADE = { code: "42501", message: 'new row violates row-level security policy "products_assinatura_insert"' };

describe("fraseDoSalvarDoProduto, a etapa do cadastro é a do Cadastro de Produtos", () => {
  it("produto novo sem internet: não afirma que nada foi gravado e manda conferir a lista", () => {
    expect(fraseDoSalvarDoProduto(SEM_REDE, { etapa: "produto", novo: true }))
      .toBe("Sem internet, não deu para saber se o cadastro foi gravado. Feche a janela e confira a lista antes de cadastrar de novo.");
  });

  it("edição sem internet: manda salvar de novo", () => {
    expect(fraseDoSalvarDoProduto(SEM_REDE, { etapa: "produto" }))
      .toBe("Sem internet, não deu para saber se a mudança foi gravada. Confira a internet e salve de novo.");
  });

  it("recusa de acesso: a frase de acesso, nunca o texto do banco", () => {
    expect(fraseDoSalvarDoProduto(RECUSA, { etapa: "produto", novo: true })).toBe(ACESSO_PODE_TER_MUDADO);
  });

  it("o resto: uma frase só, sem o texto do banco", () => {
    expect(fraseDoSalvarDoProduto(DO_BANCO, { etapa: "produto", novo: true })).toBe("Não deu para salvar. Nada foi gravado, tente de novo.");
  });
});

describe("fraseDoSalvarDoProduto, a foto e a galeria", () => {
  it("depois do produto novo cadastrado, diz que ele foi cadastrado e o que resolve", () => {
    expect(fraseDoSalvarDoProduto(SEM_REDE, { etapa: "foto", novo: true, produtoGravado: true }))
      .toBe("O produto foi cadastrado, mas a foto não foi enviada. Confira a internet e toque em Salvar de novo.");
    expect(fraseDoSalvarDoProduto(DO_STORAGE_RECUSA, { etapa: "foto", novo: true, produtoGravado: true }))
      .toBe(`O produto foi cadastrado, mas a foto não foi enviada. ${ACESSO_MUDOU_SAIA_E_ENTRE}`);
    expect(fraseDoSalvarDoProduto({ message: "Payload too large" }, { etapa: "foto", novo: true, produtoGravado: true }))
      .toBe("O produto foi cadastrado, mas a foto não foi enviada. Tente uma foto JPG ou PNG de até 8 MB.");
  });

  it("na edição com nome e preço gravados, diz isso", () => {
    expect(fraseDoSalvarDoProduto(SEM_REDE, { etapa: "galeria", produtoGravado: true }))
      .toBe("O nome e o preço foram salvos, mas a foto da galeria não foi usada. Confira a internet e toque em Salvar de novo.");
  });

  it("sem nada gravado antes, diz só o que falhou", () => {
    expect(fraseDoSalvarDoProduto(SEM_REDE, { etapa: "foto" }))
      .toBe("A foto não foi enviada. Confira a internet e toque em Salvar de novo.");
    expect(fraseDoSalvarDoProduto({ message: "Object not found" }, { etapa: "galeria" }))
      .toBe("A foto da galeria não foi usada. Toque em Salvar de novo ou escolha outra foto.");
  });

  it("a mensalidade tem a frase dela", () => {
    expect(fraseDoSalvarDoProduto(MENSALIDADE, { etapa: "foto", novo: true, produtoGravado: true }))
      .toBe(`O produto foi cadastrado, mas a foto não foi enviada. ${BLOQUEADO_PELA_MENSALIDADE}`);
  });
});

describe("fraseDoSalvarDoProduto, a camada do delivery", () => {
  it("produto novo cadastrado e a camada recusada pelo banco: diz que ainda não entrou no cardápio do delivery", () => {
    expect(fraseDoSalvarDoProduto(DO_BANCO, { etapa: "delivery", novo: true, produtoGravado: true }))
      .toBe("O produto foi cadastrado, mas ainda não entrou no cardápio do delivery. Toque em Salvar de novo.");
  });

  it("sem internet, não afirma que não entrou", () => {
    expect(fraseDoSalvarDoProduto(SEM_REDE, { etapa: "delivery", novo: true, produtoGravado: true }))
      .toBe("O produto foi cadastrado, mas sem internet não deu para saber se ele entrou no cardápio do delivery. Confira a internet e toque em Salvar de novo.");
    expect(fraseDoSalvarDoProduto(SEM_REDE, { etapa: "delivery", produtoGravado: true }))
      .toBe("O nome e o preço foram salvos, mas sem internet não deu para saber se a foto e a descrição foram salvas. Confira a internet e toque em Salvar de novo.");
  });

  it("na edição, com nome e preço gravados e a recusa de acesso", () => {
    expect(fraseDoSalvarDoProduto(RECUSA, { etapa: "delivery", produtoGravado: true }))
      .toBe(`O nome e o preço foram salvos, mas a foto e a descrição não. ${ACESSO_MUDOU_SAIA_E_ENTRE}`);
  });

  it("sem nada gravado antes (a edição no integrado), é a frase da edição", () => {
    expect(fraseDoSalvarDoProduto(SEM_REDE, { etapa: "delivery" }))
      .toBe("Sem internet, não deu para saber se a mudança foi gravada. Confira a internet e salve de novo.");
    expect(fraseDoSalvarDoProduto(RECUSA, { etapa: "delivery" })).toBe(ACESSO_PODE_TER_MUDADO);
    expect(fraseDoSalvarDoProduto(DO_BANCO, { etapa: "delivery" })).toBe("Não deu para salvar. Nada foi gravado, tente de novo.");
  });

  it("nenhuma frase leva o texto do banco ou do navegador", () => {
    for (const erro of [SEM_REDE, RECUSA, DO_STORAGE_RECUSA, DO_BANCO, MENSALIDADE, { message: "Payload too large" }]) {
      for (const etapa of ["produto", "foto", "galeria", "delivery"]) {
        for (const produtoGravado of [false, true]) {
          const frase = fraseDoSalvarDoProduto(erro, { etapa, novo: true, produtoGravado });
          expect(frase).not.toMatch(/fetch|violates|policy|payload|constraint/i);
        }
      }
    }
  });
});
