// Ajuste da integração da rodada 298: o Salvar do produto do delivery mostrava
// o texto cru do banco ou do navegador ("Failed to fetch", "new row violates
// row-level security policy") e, no produto novo sem resposta, deixava tentar
// de novo como se nada tivesse sido gravado. A etapa do cadastro usa a frase do
// Cadastro de Produtos (rodada 300); as outras dizem o que já ficou gravado.
//
// Ajuste 2 da integração da rodada 298 (pontos 6 e 7, no ajuste 3 da integração
// das rodadas 298 a 300): no produto novo sem resposta, a frase manda deixar a
// janela aberta e tocar em Salvar (que confere na lista relida e não repete o
// produto) e diz a verdade sobre onde ele aparece no integrado e no só delivery;
// a foto que falha não segura mais a camada do delivery, e a frase fala só da
// foto; e a foto já enviada com a camada que falha não vira "Nada foi gravado".
import { describe, it, expect } from "vitest";
import { fraseDoSalvarDoProduto } from "./fraseDoProdutoDoDelivery";
import { ACESSO_PODE_TER_MUDADO, ACESSO_MUDOU_SAIA_E_ENTRE, BLOQUEADO_PELA_MENSALIDADE } from "@/features/cardapio/regras/recusaDeAcesso";

const SEM_REDE = { message: "TypeError: Failed to fetch" };
const RECUSA = { code: "42501", message: 'new row violates row-level security policy for table "products"' };
const DO_STORAGE_RECUSA = { name: "StorageApiError", message: "new row violates row-level security policy", status: 403 };
const DO_BANCO = { code: "23503", message: 'insert or update on table "produto_delivery" violates foreign key constraint' };
const MENSALIDADE = { code: "42501", message: 'new row violates row-level security policy "products_assinatura_insert"' };

const NAO_SABE = "Sem internet, não deu para saber se o cadastro foi gravado. Deixe a janela aberta e toque em Salvar quando a internet voltar: se ele já foi gravado, o Salvar termina o mesmo produto.";
const SEM_RESPOSTA_SO_DELIVERY = `${NAO_SABE} Fechada a janela, ele pode ficar gravado sem aparecer no cardápio do delivery.`;
const SEM_RESPOSTA_INTEGRADO = `${NAO_SABE} Se fechar, procure o nome no cardápio e em “Escolher e importar” antes de cadastrar de novo.`;

describe("fraseDoSalvarDoProduto, a etapa do cadastro", () => {
  it("produto novo sem internet, no modo só delivery: manda deixar a janela aberta, e diz que fechada ele pode não aparecer", () => {
    expect(fraseDoSalvarDoProduto(SEM_REDE, { etapa: "produto", novo: true })).toBe(SEM_RESPOSTA_SO_DELIVERY);
  });

  it("produto novo sem internet, no integrado: diz onde procurar se fechar", () => {
    expect(fraseDoSalvarDoProduto(SEM_REDE, { etapa: "produto", novo: true, integrado: true })).toBe(SEM_RESPOSTA_INTEGRADO);
  });

  it("a releitura antes do Salvar seguinte que falha sem internet diz o mesmo: ainda não dá para saber", () => {
    expect(fraseDoSalvarDoProduto(SEM_REDE, { etapa: "conferir", novo: true })).toBe(SEM_RESPOSTA_SO_DELIVERY);
    expect(fraseDoSalvarDoProduto(SEM_REDE, { etapa: "conferir", novo: true, integrado: true })).toBe(SEM_RESPOSTA_INTEGRADO);
  });

  // Segundo ajuste da revisão da rodada 300: qualquer falha da releitura dava a
  // frase de sem internet. Com o acesso recusado, a pessoa esperava uma internet
  // que já tinha voltado, e o Salvar nunca seguia.
  it("a releitura recusada pelo acesso ou pela mensalidade diz a frase da recusa, e não manda esperar a internet", () => {
    expect(fraseDoSalvarDoProduto(RECUSA, { etapa: "conferir", novo: true }))
      .toBe(`Não deu para conferir se o cadastro foi gravado. ${ACESSO_MUDOU_SAIA_E_ENTRE} Fechada a janela, ele pode ficar gravado sem aparecer no cardápio do delivery.`);
    expect(fraseDoSalvarDoProduto(MENSALIDADE, { etapa: "conferir", novo: true, integrado: true }))
      .toBe(`Não deu para conferir se o cadastro foi gravado. ${BLOQUEADO_PELA_MENSALIDADE} Se fechar, procure o nome no cardápio e em “Escolher e importar” antes de cadastrar de novo.`);
  });

  it("a releitura que falha por outro motivo manda tocar em Salvar de novo, sem falar de internet", () => {
    expect(fraseDoSalvarDoProduto(DO_BANCO, { etapa: "conferir", novo: true, integrado: true }))
      .toBe("Não deu para conferir se o cadastro foi gravado. Toque em Salvar de novo: se ele já foi gravado, o Salvar termina o mesmo produto. Se fechar, procure o nome no cardápio e em “Escolher e importar” antes de cadastrar de novo.");
  });

  // Rodada 336 (TD093): o Salvar seguinte manda o mesmo cadastro com a mesma chave
  // da tentativa. Se a releitura veio antes de o banco terminar de gravar o
  // primeiro, o banco recusa a chave repetida: o produto já está gravado, e o Salvar
  // seguinte o acha pela chave. Antes, a frase seria "Nada foi gravado".
  it("produto novo com a chave da tentativa já gravada: diz que ele já está gravado e que o Salvar termina o mesmo produto", () => {
    const JA_GRAVADO = {
      code: "23505",
      message: 'duplicate key value violates unique constraint "products_chave_do_cadastro_unica"',
      details: "Key (tenant_id, chave_do_cadastro)=(a, b) already exists.",
    };
    const frase = "O cadastro deste produto já tinha sido gravado. Toque em Salvar de novo: o Salvar termina o mesmo produto, sem repetir.";
    expect(fraseDoSalvarDoProduto(JA_GRAVADO, { etapa: "produto", novo: true })).toBe(frase);
    expect(fraseDoSalvarDoProduto(JA_GRAVADO, { etapa: "produto", novo: true, integrado: true })).toBe(frase);
    expect(frase).not.toMatch(/Nada foi gravado|duplicate|chave_do_cadastro/);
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

describe("fraseDoSalvarDoProduto, a foto e a galeria (a camada do delivery já foi gravada)", () => {
  it("no produto novo, diz que ele entrou no cardápio do delivery e que só a foto faltou", () => {
    expect(fraseDoSalvarDoProduto(SEM_REDE, { etapa: "foto", novo: true, produtoGravado: true }))
      .toBe("O produto entrou no cardápio do delivery, mas a foto não foi enviada. Confira a internet e toque em Salvar de novo.");
    expect(fraseDoSalvarDoProduto(DO_STORAGE_RECUSA, { etapa: "foto", novo: true, produtoGravado: true }))
      .toBe(`O produto entrou no cardápio do delivery, mas a foto não foi enviada. ${ACESSO_MUDOU_SAIA_E_ENTRE}`);
    expect(fraseDoSalvarDoProduto({ message: "Payload too large" }, { etapa: "foto", novo: true, produtoGravado: true }))
      .toBe("O produto entrou no cardápio do delivery, mas a foto não foi enviada. Tente uma foto JPG ou PNG de até 8 MB.");
  });

  it("na edição, diz que o resto foi salvo", () => {
    expect(fraseDoSalvarDoProduto(SEM_REDE, { etapa: "galeria", produtoGravado: true }))
      .toBe("O resto foi salvo, mas a foto da galeria não foi usada. Confira a internet e toque em Salvar de novo.");
    expect(fraseDoSalvarDoProduto({ message: "Object not found" }, { etapa: "galeria" }))
      .toBe("O resto foi salvo, mas a foto da galeria não foi usada. Toque em Salvar de novo ou escolha outra foto.");
    expect(fraseDoSalvarDoProduto(SEM_REDE, { etapa: "foto" }))
      .toBe("O resto foi salvo, mas a foto não foi enviada. Confira a internet e toque em Salvar de novo.");
  });

  it("a mensalidade tem a frase dela", () => {
    expect(fraseDoSalvarDoProduto(MENSALIDADE, { etapa: "foto", novo: true, produtoGravado: true }))
      .toBe(`O produto entrou no cardápio do delivery, mas a foto não foi enviada. ${BLOQUEADO_PELA_MENSALIDADE}`);
  });
});

describe("fraseDoSalvarDoProduto, a camada do delivery", () => {
  it("produto novo cadastrado e a camada recusada pelo banco: diz que ainda não entrou no cardápio do delivery", () => {
    expect(fraseDoSalvarDoProduto(DO_BANCO, { etapa: "delivery", novo: true, produtoGravado: true }))
      .toBe("O produto foi cadastrado, mas ainda não entrou no cardápio do delivery. Toque em Salvar de novo.");
  });

  it("produto novo com a foto e a camada falhando: diz as duas coisas", () => {
    expect(fraseDoSalvarDoProduto(DO_BANCO, { etapa: "delivery", novo: true, produtoGravado: true, fotoFalhou: "foto" }))
      .toBe("O produto foi cadastrado, mas a foto não foi enviada e ele ainda não entrou no cardápio do delivery. Toque em Salvar de novo.");
    expect(fraseDoSalvarDoProduto(SEM_REDE, { etapa: "delivery", novo: true, produtoGravado: true, fotoFalhou: "galeria" }))
      .toBe("O produto foi cadastrado, mas a foto da galeria não foi usada e sem internet não deu para saber se ele entrou no cardápio do delivery. Confira a internet e toque em Salvar de novo.");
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

  it("na edição do modo só delivery com a foto nova já enviada, diz que só a descrição faltou", () => {
    expect(fraseDoSalvarDoProduto(DO_BANCO, { etapa: "delivery", produtoGravado: true, fotoEnviada: true }))
      .toBe("O nome e o preço foram salvos e a foto nova foi enviada, mas a descrição não. Toque em Salvar de novo.");
    expect(fraseDoSalvarDoProduto(SEM_REDE, { etapa: "delivery", produtoGravado: true, fotoEnviada: true }))
      .toBe("O nome e o preço foram salvos e a foto nova foi enviada, mas sem internet não deu para saber se a descrição foi salva. Confira a internet e toque em Salvar de novo.");
  });

  it("na edição do integrado com a foto nova já enviada, não diz que nada foi gravado: a foto já trocou", () => {
    expect(fraseDoSalvarDoProduto(DO_BANCO, { etapa: "delivery", fotoEnviada: true }))
      .toBe("A foto nova foi enviada, mas a descrição não foi salva. Toque em Salvar de novo.");
    expect(fraseDoSalvarDoProduto(SEM_REDE, { etapa: "delivery", fotoEnviada: true }))
      .toBe("A foto nova foi enviada, mas sem internet não deu para saber se a descrição foi salva. Confira a internet e toque em Salvar de novo.");
    expect(fraseDoSalvarDoProduto(RECUSA, { etapa: "delivery", fotoEnviada: true }))
      .toBe(`A foto nova foi enviada, mas a descrição não foi salva. ${ACESSO_MUDOU_SAIA_E_ENTRE}`);
  });

  it("sem nada gravado antes (a edição no integrado sem foto nova), é a frase da edição", () => {
    expect(fraseDoSalvarDoProduto(SEM_REDE, { etapa: "delivery" }))
      .toBe("Sem internet, não deu para saber se a mudança foi gravada. Confira a internet e salve de novo.");
    expect(fraseDoSalvarDoProduto(RECUSA, { etapa: "delivery" })).toBe(ACESSO_PODE_TER_MUDADO);
    expect(fraseDoSalvarDoProduto(DO_BANCO, { etapa: "delivery" })).toBe("Não deu para salvar. Nada foi gravado, tente de novo.");
    expect(fraseDoSalvarDoProduto(DO_BANCO, { etapa: "delivery", fotoFalhou: "foto" })).toBe("Não deu para salvar. Nada foi gravado, tente de novo.");
  });

  it("nenhuma frase leva o texto do banco ou do navegador", () => {
    for (const erro of [SEM_REDE, RECUSA, DO_STORAGE_RECUSA, DO_BANCO, MENSALIDADE, { message: "Payload too large" }]) {
      for (const etapa of ["produto", "conferir", "foto", "galeria", "delivery"]) {
        for (const produtoGravado of [false, true]) {
          for (const extra of [{}, { integrado: true }, { fotoEnviada: true }, { fotoFalhou: "foto" }]) {
            for (const novo of [false, true]) {
              const frase = fraseDoSalvarDoProduto(erro, { etapa, novo, produtoGravado, ...extra });
              expect(frase).not.toMatch(/fetch|violates|policy|payload|constraint/i);
              expect(frase).not.toMatch(/undefined|null/);
            }
          }
        }
      }
    }
  });
});
