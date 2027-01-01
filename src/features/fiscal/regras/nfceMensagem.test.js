import { describe, it, expect } from "vitest";
import {
  mensagemDesfechoNfce, limparDetalheTecnico, notaFicaNaFila, destinoDaNotaNoDreno, produtosSemImposto,
  LIMITE_FALHAS_COM_NUMERO_RESERVADO,
} from "./nfceMensagem";

describe("limparDetalheTecnico", () => {
  it("remove o endereço do servidor do texto", () => {
    expect(limparDetalheTecnico("Failed to fetch (jgdvylwiuqgjtavffguc.supabase.co)"))
      .toBe("Failed to fetch");
    expect(limparDetalheTecnico("erro em https://algum.host/functions/v1/emitir-nfce"))
      .toBe("erro em");
  });

  it("preserva texto sem endereço", () => {
    expect(limparDetalheTecnico("Rejeicao: CPF do destinatario invalido"))
      .toBe("Rejeicao: CPF do destinatario invalido");
  });

  it("aceita entrada ausente", () => {
    expect(limparDetalheTecnico(null)).toBe("");
    expect(limparDetalheTecnico(undefined)).toBe("");
  });
});

describe("mensagemDesfechoNfce", () => {
  it("erro de rede com a nota na fila: promete o reenvio automático", () => {
    const m = mensagemDesfechoNfce({ status: "erro", detalhe: "Failed to fetch", naFila: true });
    expect(m.automatico).toBe(true);
    expect(m.texto).toMatch(/fila/i);
    expect(m.motivo).toBeNull();
  });

  it("nunca leva o detalhe técnico do erro para a tela", () => {
    const m = mensagemDesfechoNfce({
      status: "erro",
      detalhe: "Failed to fetch (jgdvylwiuqgjtavffguc.supabase.co)",
      naFila: false,
    });
    expect(JSON.stringify(m)).not.toMatch(/supabase|failed to fetch/i);
    expect(m.automatico).toBe(false);
  });

  it("rejeitada mostra o motivo da SEFAZ, sem endereço de servidor", () => {
    const m = mensagemDesfechoNfce({
      status: "rejeitada",
      detalhe: "Rejeicao: Duplicidade de NF-e (consulta em jgdvylwiuqgjtavffguc.supabase.co)",
    });
    expect(m.motivo).toMatch(/Duplicidade/);
    expect(m.motivo).not.toMatch(/supabase/);
    expect(m.automatico).toBe(false);
  });

  it("sem_chave orienta a concluir a configuração fiscal", () => {
    const m = mensagemDesfechoNfce({ status: "sem_chave" });
    expect(m.titulo).toMatch(/configurada/i);
    expect(m.motivo).toBeNull();
  });

  it("status desconhecido/ausente não trata a venda como falha", () => {
    for (const r of [null, undefined, {}, { status: "outro" }]) {
      const m = mensagemDesfechoNfce(r);
      expect(m.texto).toMatch(/venda está registrada/i);
      expect(m.automatico).toBe(false);
    }
  });

  // C4 da varredura de 2026-12-17: cortesia não pede nota, e quem está no
  // caixa precisa saber por que nenhuma nota saiu.
  // C-13 do raio-x: a frase diz o que aconteceu sem afirmar a regra fiscal,
  // que ainda está com o contador.
  it("sem_valor diz que a venda não teve valor a pagar, sem afirmar a regra e sem prometer reenvio", () => {
    const m = mensagemDesfechoNfce({ status: "sem_valor", detalhe: "texto do sistema" });
    expect(m.titulo).toMatch(/não teve valor a pagar/i);
    expect(`${m.titulo} ${m.texto}`).not.toMatch(/não gera nota/i);
    expect(m.texto).not.toMatch(/Notas emitidas/);
    expect(m.motivo).toBeNull();
    expect(m.automatico).toBe(false);
    expect(`${m.titulo} ${m.texto}`).not.toContain("—");
  });

  it("toda mensagem afirma que a venda está registrada", () => {
    for (const status of ["erro", "rejeitada", "sem_chave", "sem_valor"]) {
      expect(mensagemDesfechoNfce({ status }).texto).toMatch(/venda está registrada/i);
    }
  });
});

// Frente 5 do raio-x da nota fiscal: cada desfecho diz o que aconteceu e o que
// fazer, e só a falha de conexão promete "assim que a conexão voltar".
describe("mensagemDesfechoNfce, frente 5 do raio-x", () => {
  const todos = [
    "rejeitada", "sem_chave", "sem_valor", "certificado", "configuracao", "cadastro_fiscal", "sem_permissao",
    "venda_cancelada", "em_andamento", "venda_nao_gravada", "nao_confere", "numero_reservado", "recusada",
    "sessao", "erro",
  ];

  it("T-3: a rejeição no formato real da função (cStat e xMotivo, sem detalhe) chega traduzida à tela", () => {
    const m = mensagemDesfechoNfce({ status: "rejeitada", cStat: "209", xMotivo: "Rejeicao: IE do emitente invalida" });
    expect(m.titulo).toMatch(/Inscrição Estadual/);
    expect(m.texto).toMatch(/venda está registrada/i);
    expect(m.motivo).toBe("código 209, IE do emitente invalida");
  });

  it("T-3: código desconhecido mostra o texto da SEFAZ para o contador", () => {
    const m = mensagemDesfechoNfce({ status: "rejeitada", cStat: "373", xMotivo: "Rejeicao: Descricao do primeiro item diferente" });
    expect(m.motivo).toMatch(/^código 373/);
  });

  it("C-3 e T-9: certificado recusado é aviso com o motivo e pendência, não silêncio", () => {
    const m = mensagemDesfechoNfce({ status: "certificado", detalhe: "Este certificado venceu em 16/12/2026. Renove com a certificadora e envie o novo.", naFila: true });
    expect(m.titulo).toMatch(/certificado digital/i);
    expect(m.texto).toMatch(/venceu em 16\/12\/2026/);
    expect(m.texto).toMatch(/pendente/);
    expect(m.texto).not.toMatch(/conexão/);
    expect(m.automatico).toBe(true);
    expect(m.motivo).toBeNull(); // não é texto da SEFAZ
  });

  it("T-1: falta de imposto diz o nome de cada produto, uma vez, e não promete reenvio", () => {
    const m = mensagemDesfechoNfce({
      status: "cadastro_fiscal",
      cadastroFiscalPendente: [
        { cProd: "1", xProd: "X-Burguer", motivo: "sem cadastro fiscal" },
        { cProd: "2", xProd: "Coca lata", motivo: "sem cadastro fiscal" },
        { cProd: "1", xProd: "X-Burguer", motivo: "sem cadastro fiscal" },
      ],
    });
    expect(m.texto).toMatch(/Faltam os impostos de: X-Burguer, Coca lata\./);
    expect(m.texto).toMatch(/Gestão, Impostos/);
    expect(m.texto).not.toMatch(/conexão/);
    expect(m.automatico).toBe(false);
  });

  it("T-11: sem permissão repete a frase da função e não fala de conexão", () => {
    const m = mensagemDesfechoNfce({ status: "sem_permissao", detalhe: "Seu acesso não permite emitir nota fiscal. Fale com o gerente." });
    expect(m.texto).toMatch(/Seu acesso não permite/);
    expect(m.texto).not.toMatch(/conexão/);
    expect(m.automatico).toBe(false);
  });

  it("T-11 e C-5: o número reservado aparece no título e o texto manda inutilizar", () => {
    const m = mensagemDesfechoNfce({ status: "numero_reservado", numero: 123, naFila: true });
    expect(m.titulo).toBe("A nota não saiu, e o número 123 ficou reservado.");
    expect(m.texto).toMatch(/inutilizar/);
    expect(mensagemDesfechoNfce({ status: "numero_reservado", naFila: false }).texto).toMatch(/parou de tentar/);
  });

  it("T-11: o servidor que falhou (5xx) não vira frase de conexão", () => {
    const servidor = mensagemDesfechoNfce({ status: "erro", causa: "servidor", naFila: true });
    expect(servidor.texto).not.toMatch(/conexão voltar/);
    expect(servidor.texto).toMatch(/servidor/);
    const rede = mensagemDesfechoNfce({ status: "erro", causa: "rede", naFila: true });
    expect(rede.texto).toMatch(/conexão voltar/);
  });

  it("a frase de conexão aparece só na falha de rede", () => {
    for (const status of todos.filter((s) => s !== "erro")) {
      const m = mensagemDesfechoNfce({ status, naFila: true, detalhe: "x" });
      expect(`${m.titulo} ${m.texto}`, status).not.toMatch(/conexão voltar/);
    }
  });

  it("nenhuma frase tem travessão", () => {
    for (const status of todos) {
      for (const naFila of [true, false]) {
        const m = mensagemDesfechoNfce({ status, naFila });
        expect(`${m.titulo} ${m.texto} ${m.motivo ?? ""}`, status).not.toContain("—");
      }
    }
  });
});

describe("notaFicaNaFila", () => {
  it("só a falha de conexão e as pendências que se resolvem sozinhas ficam na fila", () => {
    for (const status of ["erro", "sessao", "certificado", "configuracao", "em_andamento", "venda_nao_gravada", "numero_reservado"]) {
      expect(notaFicaNaFila({ status }), status).toBe(true);
    }
    for (const status of ["autorizada", "rejeitada", "pendente", "sem_chave", "sem_valor", "desligada", "cadastro_fiscal", "sem_permissao", "venda_cancelada", "nao_confere", "recusada"]) {
      expect(notaFicaNaFila({ status }), status).toBe(false);
    }
    expect(notaFicaNaFila(null)).toBe(false);
  });
});

describe("destinoDaNotaNoDreno", () => {
  it("T-1 e C-4: produto sem imposto, venda cancelada e nota que não confere saem da fila", () => {
    for (const status of ["cadastro_fiscal", "venda_cancelada", "nao_confere", "recusada", "autorizada", "desligada", "sem_valor"]) {
      expect(destinoDaNotaNoDreno({ status }).sai, status).toBe(true);
    }
  });

  it("falha de conexão, certificado, falta de permissão, sem_chave e desfecho desconhecido ficam", () => {
    for (const status of ["erro", "certificado", "configuracao", "sem_permissao", "sem_chave", "em_andamento", "venda_nao_gravada", "sessao", "outro"]) {
      expect(destinoDaNotaNoDreno({ status }).sai, status).toBe(false);
    }
  });

  it("C-5: conta as falhas com número reservado e desiste no limite", () => {
    const primeira = destinoDaNotaNoDreno({ status: "numero_reservado", numero: 11 }, { falhasComNumero: 1, numerosReservados: [10] });
    expect(primeira).toEqual({
      sai: false, falhasComNumero: 2, numerosReservados: [10, 11],
      marcar: { falhasComNumero: 2, numerosReservados: [10, 11] },
    });
    const ultima = destinoDaNotaNoDreno({ status: "numero_reservado", numero: 12 }, primeira.marcar);
    expect(LIMITE_FALHAS_COM_NUMERO_RESERVADO).toBe(3);
    expect(ultima).toMatchObject({ sai: true, desistiu: true, falhasComNumero: 3, numerosReservados: [10, 11, 12] });
  });

  it("C-5: o pedido antigo, sem contagem, começa do zero", () => {
    expect(destinoDaNotaNoDreno({ status: "numero_reservado", numero: 5 }, {})).toMatchObject({ sai: false, falhasComNumero: 1, numerosReservados: [5] });
  });
});

describe("produtosSemImposto", () => {
  it("usa o código quando falta o nome e ignora entradas vazias", () => {
    expect(produtosSemImposto({ cadastroFiscalPendente: [{ cProd: "9" }, null, { xProd: "  " }] })).toEqual(["9"]);
    expect(produtosSemImposto({})).toEqual([]);
  });
});
