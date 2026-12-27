import { describe, it, expect } from "vitest";
import {
  semRespostaNoProdutoDoGrupo, conferenciaQueFalhouNoGrupo, gravadosForaDoGrupo, jaCadastradosSemAjuste,
  gravadosEsperandoOCadastrar,
  NADA_GRAVADO, ACESSO_PODE_TER_MUDADO, ACESSO_MUDOU_SAIA_E_ENTRE, BLOQUEADO_PELA_MENSALIDADE,
  recusaDeAcesso, fraseDaRecusa, comFraseDaRecusa, fraseDaGravacaoDoProduto,
} from "./recusaDeAcesso";

// Rodada 300: a gravação do cardápio recusada a quem perdeu o cargo de gestão
// com a tela aberta. O banco recusa de três jeitos (a 20270331): o insert com
// 42501 e o texto da regra em inglês; o update e o delete sem linha nenhuma.

const RLS_DO_INSERT = {
  code: "42501",
  message: 'new row violates row-level security policy "products_insert_so_gestao_ativa" for table "products"',
};

describe("a recusa por acesso no cardápio (rodada 300)", () => {
  it("reconhece o 42501, a gravação sem linha, a recusa conferida e a das funções do cadastro", () => {
    expect(recusaDeAcesso(RLS_DO_INSERT)).toBe(true);
    expect(recusaDeAcesso({ code: "no_rows_updated", message: "Nenhuma linha atualizada" })).toBe(true);
    expect(recusaDeAcesso({ code: "no_rows_deleted" })).toBe(true);
    expect(recusaDeAcesso({ code: NADA_GRAVADO })).toBe(true);
    // salvar_combo e salvar_subproduto: "não existe mais, ou seu usuário não pode alterá-lo".
    expect(recusaDeAcesso({ code: "P0002", message: "Este combo não existe mais, ou seu usuário não pode alterá-lo." })).toBe(true);
  });

  it("não confunde com a rede, o combo que prende o produto ou a sessão que mudou", () => {
    expect(recusaDeAcesso(null)).toBe(false);
    expect(recusaDeAcesso({ message: "TypeError: Failed to fetch" })).toBe(false);
    expect(recusaDeAcesso({ code: "23503", message: "violates foreign key constraint" })).toBe(false);
    expect(recusaDeAcesso({ code: "sessao_mudou", message: "O produto não foi cadastrado, porque a sessão mudou." })).toBe(false);
    expect(recusaDeAcesso({ code: "P0001", message: "Informe o nome do combo." })).toBe(false);
  });

  it("troca só a frase, e o código continua para quem decide pela recusa", () => {
    const traduzido = comFraseDaRecusa(RLS_DO_INSERT);
    expect(traduzido).toEqual({ code: "42501", message: ACESSO_PODE_TER_MUDADO });
    const rede = { message: "TypeError: Failed to fetch" };
    expect(comFraseDaRecusa(rede)).toBe(rede);
    expect(comFraseDaRecusa(null)).toBeNull();
  });

  it("a frase é a da main, a única coisa que resolve", () => {
    expect(ACESSO_PODE_TER_MUDADO).toBe("Nada foi gravado. Seu acesso pode ter mudado: saia do sistema e entre de novo.");
  });
});

describe("a frase do salvar do produto (rodada 300)", () => {
  it("a recusa por acesso diz a única coisa que resolve, nunca o texto do banco", () => {
    expect(fraseDaGravacaoDoProduto(RLS_DO_INSERT)).toBe(ACESSO_PODE_TER_MUDADO);
    expect(fraseDaGravacaoDoProduto({ code: "no_rows_updated", message: "Nenhuma linha atualizada, sem permissão ou produto inexistente." }))
      .toBe(ACESSO_PODE_TER_MUDADO);
  });

  // Ajuste da revisão, ponto 3: a falha de rede pode chegar depois de o banco
  // gravar (a resposta se perdeu). Dizer "Nada foi gravado" levava a cadastrar
  // de novo, e o produto ficava repetido.
  it("sem internet, não afirma que nada foi gravado e manda conferir a lista antes de cadastrar de novo", () => {
    const novo = fraseDaGravacaoDoProduto({ message: "TypeError: Failed to fetch" }, { novo: true });
    expect(novo).toBe("Sem internet, não deu para saber se o cadastro foi gravado. Feche a janela e confira a lista antes de cadastrar de novo.");
    const edicao = fraseDaGravacaoDoProduto({ message: "TypeError: Failed to fetch" });
    expect(edicao).toBe("Sem internet, não deu para saber se a mudança foi gravada. Confira a internet e salve de novo.");
    expect(novo).not.toMatch(/Nada foi gravado/);
    expect(edicao).not.toMatch(/Nada foi gravado/);
  });

  // Ajuste da revisão, ponto 5: o número acima do que a coluna guarda nunca se
  // resolve tentando de novo.
  it("o número grande demais diz qual campo conferir", () => {
    const estouro = { code: "22003", message: "numeric field overflow", details: "A field with precision 12, scale 2 must round to an absolute value less than 10^10." };
    expect(fraseDaGravacaoDoProduto(estouro)).toBe("Não deu para salvar: um número é grande demais. Confira o preço e quanto uma unidade vendida gasta do estoque.");
    expect(fraseDaGravacaoDoProduto(estouro, { novo: true })).not.toMatch(/tente de novo/i);
  });

  it("a frase da sessão que mudou, que é nossa, passa como veio", () => {
    const erro = { code: "sessao_mudou", message: "O produto não foi cadastrado, porque a sessão mudou. Entre de novo e tente outra vez." };
    expect(fraseDaGravacaoDoProduto(erro)).toBe(erro.message);
  });

  it("qualquer outro erro do banco vira uma frase em português, sem o texto dele", () => {
    const frase = fraseDaGravacaoDoProduto({ code: "22P02", message: 'invalid input syntax for type numeric: "abc"' });
    expect(frase).toBe("Não deu para salvar. Nada foi gravado, tente de novo.");
    expect(fraseDaGravacaoDoProduto(undefined)).toBe("Não deu para salvar. Nada foi gravado, tente de novo.");
  });
});

// Ajuste da revisão, ponto 4: products e config têm as regras RESTRICTIVE da
// mensalidade (20260720). Com a assinatura vencida e a tela aberta, o insert
// volta 42501 com o nome da regra, que a recusa de acesso também pegava: a tela
// mandava sair e entrar de novo e relia o cadastro à toa.
describe("a recusa pela mensalidade não é recusa de acesso (ajuste da revisão)", () => {
  const PELA_MENSALIDADE = {
    code: "42501",
    message: 'new row violates row-level security policy "products_assinatura_insert" for table "products"',
  };
  const DA_FUNCAO = { code: "42501", message: "O estabelecimento está bloqueado pela mensalidade." };

  it("não conta como acesso, e a frase é a da mensalidade, a mesma do resto do app", () => {
    expect(recusaDeAcesso(PELA_MENSALIDADE)).toBe(false);
    expect(recusaDeAcesso(DA_FUNCAO)).toBe(false);
    expect(BLOQUEADO_PELA_MENSALIDADE).toBe("O sistema está bloqueado pela mensalidade. O dono ou o gerente pode regularizar em Configurações, Minha assinatura.");
    expect(fraseDaRecusa(PELA_MENSALIDADE)).toBe(BLOQUEADO_PELA_MENSALIDADE);
    expect(fraseDaRecusa(DA_FUNCAO)).toBe(BLOQUEADO_PELA_MENSALIDADE);
    expect(fraseDaGravacaoDoProduto(PELA_MENSALIDADE, { novo: true })).toBe(BLOQUEADO_PELA_MENSALIDADE);
  });

  it("o erro traduzido leva o código da mensalidade, e continua sendo da mensalidade depois", () => {
    const traduzido = comFraseDaRecusa(PELA_MENSALIDADE);
    expect(traduzido).toEqual({ code: "mensalidade_atrasada", message: BLOQUEADO_PELA_MENSALIDADE });
    expect(recusaDeAcesso(traduzido)).toBe(false);
    expect(fraseDaRecusa(traduzido)).toBe(BLOQUEADO_PELA_MENSALIDADE);
  });

  it("a regra de cargo sem nome e a gravação sem linha continuam sendo de acesso", () => {
    expect(recusaDeAcesso({ code: "42501", message: 'new row violates row-level security policy for table "config"' })).toBe(true);
    expect(recusaDeAcesso({ code: "no_rows_updated" })).toBe(true);
    expect(fraseDaRecusa({ code: "no_rows_updated" })).toBe(ACESSO_PODE_TER_MUDADO);
  });
});

// Ajuste da revisão, ponto 6 (segurança A-2): a frase composta já disse que a
// primeira gravação deu certo; o "Nada foi gravado" a contradizia.
describe("a frase da recusa depois de outra que diz o que já foi gravado (ajuste da revisão)", () => {
  it("só diz o que resolve, sem o Nada foi gravado", () => {
    expect(ACESSO_MUDOU_SAIA_E_ENTRE).toBe("Seu acesso pode ter mudado: saia do sistema e entre de novo.");
    expect(ACESSO_PODE_TER_MUDADO).toBe(`Nada foi gravado. ${ACESSO_MUDOU_SAIA_E_ENTRE}`);
    expect(fraseDaRecusa(RLS_DO_INSERT, { composta: true })).toBe(ACESSO_MUDOU_SAIA_E_ENTRE);
    expect(fraseDaRecusa({ message: "TypeError: Failed to fetch" }, { composta: true })).toBeNull();
  });
});

// Ajuste 2 da integração, ponto 3: o produto novo dentro do grupo de escolha sem
// resposta do banco. A primeira frase é a da janela do produto.
// Ajuste 3 da integração, ponto 1: a segunda mandava procurar na busca do grupo,
// que esconde o Insumo (o produto que nasce com "Vender também avulso" desligado).
// Agora a próxima tentativa confere na lista relida e põe no grupo o produto já
// gravado, sem cadastrar de novo; a frase manda tocar em Cadastrar e diz onde o
// produto aparece se a pessoa cancelar.
describe("a frase do produto novo do grupo de escolha sem resposta (ajuste 3 da integração)", () => {
  it("não afirma que não foi cadastrado, e manda tocar em Cadastrar quando a internet voltar", () => {
    expect(semRespostaNoProdutoDoGrupo(1)).toBe(
      "Sem internet, não deu para saber se o cadastro foi gravado. Quando a internet voltar, toque em Cadastrar: se ele já foi gravado, entra no grupo sem repetir, com o nome e o preço que estiverem na linha. Se cancelar, procure o nome na busca do grupo antes de cadastrar de novo.",
    );
    expect(fraseDaGravacaoDoProduto({ message: "TypeError: Failed to fetch" }, { novo: true }).startsWith("Sem internet, não deu para saber se o cadastro foi gravado.")).toBe(true);
  });

  it("com mais de um, diz quantos", () => {
    expect(semRespostaNoProdutoDoGrupo(3)).toBe(
      "Sem internet, não deu para saber se os 3 cadastros foram gravados. Quando a internet voltar, toque em Cadastrar: o que já foi gravado entra no grupo sem repetir, com o nome e o preço que estiverem nas linhas. Se cancelar, procure os nomes na busca do grupo antes de cadastrar de novo.",
    );
  });

  it("no Insumo, não manda procurar na busca do grupo, que não o mostra", () => {
    expect(semRespostaNoProdutoDoGrupo(1, { insumo: true })).toBe(
      "Sem internet, não deu para saber se o cadastro foi gravado. Quando a internet voltar, toque em Cadastrar: se ele já foi gravado, entra no grupo sem repetir, com o nome que estiver na linha. Não cancele antes: o que entra como Insumo não aparece na busca do grupo, só no Cadastro de Produtos.",
    );
    expect(semRespostaNoProdutoDoGrupo(2, { insumo: true })).toMatch(/os 2 cadastros.*Não cancele antes: o que entra como Insumo não aparece na busca do grupo/);
    expect(semRespostaNoProdutoDoGrupo(2, { insumo: true })).not.toMatch(/procure/i);
  });

  // Rodada 336 (resíduo P3 do ajuste 6 da integração da rodada 300): a linha da
  // tentativa mexida antes da releitura (o nome corrigido, o preço) grava no produto
  // já gravado o que está nela, e a frase não dizia isso.
  it("diz que o produto já gravado fica com o nome e o preço da linha, e no Insumo com o nome", () => {
    expect(semRespostaNoProdutoDoGrupo(1)).toContain("entra no grupo sem repetir, com o nome e o preço que estiverem na linha.");
    expect(semRespostaNoProdutoDoGrupo(2)).toContain("entra no grupo sem repetir, com o nome e o preço que estiverem nas linhas.");
    expect(semRespostaNoProdutoDoGrupo(1, { insumo: true })).toContain("entra no grupo sem repetir, com o nome que estiver na linha.");
    expect(semRespostaNoProdutoDoGrupo(2, { insumo: true })).toContain("entra no grupo sem repetir, com os nomes que estiverem nas linhas.");
  });
});

// Segundo ajuste da revisão da rodada 300: o Cadastrar com a releitura falhando
// voltava sem nada mudar na tela, e toda falha da releitura virava "sem internet";
// a linha mexida entre as tentativas precisa de frase própria.
describe("as frases do produto novo do grupo de escolha depois do cadastro sem resposta (segundo ajuste da revisão da rodada 300)", () => {
  const SEM_REDE = { message: "TypeError: Failed to fetch" };

  it("a releitura que falha sem internet: diz que a internet ainda não voltou e repete a frase", () => {
    expect(conferenciaQueFalhouNoGrupo(SEM_REDE, 1)).toBe(`Ainda sem internet. ${semRespostaNoProdutoDoGrupo(1)}`);
    expect(conferenciaQueFalhouNoGrupo(SEM_REDE, 2, { insumo: true })).toBe(`Ainda sem internet. ${semRespostaNoProdutoDoGrupo(2, { insumo: true })}`);
    expect(conferenciaQueFalhouNoGrupo(SEM_REDE, 0)).toBe("Ainda sem internet.");
  });

  it("a releitura recusada: a frase da recusa, sem falar de internet", () => {
    expect(conferenciaQueFalhouNoGrupo(RLS_DO_INSERT, 1))
      .toBe(`Não deu para conferir se o cadastro foi gravado. ${ACESSO_MUDOU_SAIA_E_ENTRE}`);
    expect(conferenciaQueFalhouNoGrupo({ code: "mensalidade_atrasada", message: BLOQUEADO_PELA_MENSALIDADE }, 2))
      .toBe(`Não deu para conferir se os 2 cadastros foram gravados. ${BLOQUEADO_PELA_MENSALIDADE}`);
  });

  it("a releitura que falha por outro motivo: manda tocar em Cadastrar de novo", () => {
    expect(conferenciaQueFalhouNoGrupo({ code: "PGRST301", message: "JWT expired" }, 1))
      .toBe("Não deu para conferir se o cadastro foi gravado. Toque em Cadastrar de novo.");
  });

  // Ajuste 4 da integração: a frase diz também como pô-lo no grupo, porque o
  // produto continua lembrado e o nome escrito de novo o acha, sem repetir.
  it("o produto gravado de uma linha tirada: diz que ficou fora do grupo, onde está e como pô-lo no grupo", () => {
    expect(gravadosForaDoGrupo(["Molho da casa"]))
      .toBe("“Molho da casa” já tinha sido gravado e ficou fora do grupo, porque a linha foi tirada. Ele está no Cadastro de Produtos. Para pô-lo no grupo, escreva o nome de novo numa linha e toque em Cadastrar: ele entra sem repetir.");
    expect(gravadosForaDoGrupo(["Molho da casa", "Maionese", "Vinagrete"]))
      .toBe("“Molho da casa”, “Maionese” e “Vinagrete” já tinham sido gravados e ficaram fora do grupo, porque as linhas foram tiradas. Eles estão no Cadastro de Produtos. Para pô-los no grupo, escreva os nomes de novo nas linhas e toque em Cadastrar: eles entram sem repetir.");
  });

  // Ajuste 4 da integração: o produto achado cuja linha mudou espera o Cadastrar,
  // e a tela diz isso, em vez de ficar calada (ou dizer que a linha foi tirada).
  it("o produto gravado cuja linha mudou: diz que já foi gravado e que o Cadastrar o põe no grupo como a linha está", () => {
    expect(gravadosEsperandoOCadastrar(["Molho da csa"]))
      .toBe("“Molho da csa” já foi gravado: toque em Cadastrar para ele entrar no grupo como está na linha, sem repetir.");
    expect(gravadosEsperandoOCadastrar(["Molho da csa", "Maionese"]))
      .toBe("“Molho da csa” e “Maionese” já foram gravados: toque em Cadastrar para eles entrarem no grupo como estão nas linhas, sem repetir.");
  });

  it("o produto gravado cuja linha está sem nome: manda escrever o nome antes do Cadastrar", () => {
    expect(gravadosEsperandoOCadastrar(["Molho da casa"], { semNome: true }))
      .toBe("“Molho da casa” já foi gravado: escreva o nome na linha e toque em Cadastrar para ele entrar no grupo, sem repetir.");
    expect(gravadosEsperandoOCadastrar(["Molho da casa", "Maionese"], { semNome: true }))
      .toBe("“Molho da casa” e “Maionese” já foram gravados: escreva os nomes nas linhas e toque em Cadastrar para eles entrarem no grupo, sem repetir.");
  });

  it("o produto já cadastrado que não deu para ajustar como a linha está agora", () => {
    expect(jaCadastradosSemAjuste(1, null))
      .toBe("O produto já estava cadastrado, mas não deu para salvar a mudança nele. Tente de novo.");
    expect(jaCadastradosSemAjuste(2, ACESSO_MUDOU_SAIA_E_ENTRE))
      .toBe(`2 produtos já estavam cadastrados, mas não deu para salvar a mudança neles. ${ACESSO_MUDOU_SAIA_E_ENTRE}`);
  });
});
