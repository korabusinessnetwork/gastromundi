import { describe, it, expect } from "vitest";
import { CATALOGO, ASSUNTOS, perguntaDoCatalogo, rotuloDaPergunta } from "./catalogoPerguntas";
import { palavrasRepetidas, VOCABULARIO, PALAVRAS_COMUNS, conceitoDaPalavra, corrigirPalavra } from "./vocabularioDaPergunta";
import { periodoDoMenu } from "./periodosDoMenu";
import { PERMISSION_KEYS, ROLES } from "@/constants/roles";
import { PERMISSOES_DA_GESTAO } from "@/features/admin/desktop/apoio";
import { motivoDaPerguntaFechada } from "./acessoAoJarvas";
import MODULOS from "@/constants/modulos";
import { ITENS_DO_GUIA } from "../../../../supabase/functions/_shared/guiaDoSistema.js";

const EMOJI = /(?![©®™])\p{Extended_Pictographic}/u;
const RETRATO = { hoje: "2026-12-20", dia_da_semana: 0 };
const ROTAS_DO_APP = ["/app/dashboard", "/app/relatorio", "/app/pdv", "/app/estoque", "/app/financeiro"];

describe("catálogo único de perguntas prontas (rodada 217)", () => {
  it("cada id é estável, em snake_case de até 60 letras, e único", () => {
    const ids = CATALOGO.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z][a-z0-9_]{0,59}$/);
  });

  it("cada pergunta diz o assunto, a tela (permissão), o módulo, a fonte e os sinônimos", () => {
    const assuntos = new Set(ASSUNTOS.map((a) => a.id));
    const modulos = new Set(Object.values(MODULOS));
    for (const c of CATALOGO) {
      expect(assuntos.has(c.assunto) || ["conversa", "avisos"].includes(c.assunto), c.id).toBe(true);
      expect(PERMISSION_KEYS, c.id).toContain(c.permissao);
      if (c.modulo !== null) expect(modulos.has(c.modulo), c.id).toBe(true);
      expect(c.fonte.length, c.id).toBeGreaterThan(5);
      expect(Array.isArray(c.sinonimos), c.id).toBe(true);
      expect(c.exige.length, c.id).toBeGreaterThan(0);
    }
  });

  it("o menu tem as perguntas do retrato, as 8 de Como usar e o que o Jarvas sabe fazer", () => {
    const doMenu = (assunto) => CATALOGO.filter((c) => c.menu && c.assunto === assunto).map((c) => c.id);
    expect(doMenu("vendas")).toEqual([
      "vendas_total", "comparar_periodo", "ticket_medio", "formas_pagamento", "horario_pico",
      "mais_vendidos", "melhor_dia", "cancelamentos", "descontos",
    ]);
    expect(doMenu("caixa")).toEqual(["caixa_status", "saldo_caixa", "comandas_abertas"]);
    expect(doMenu("estoque")).toEqual(["estoque_baixo", "estoque_zerado"]);
    expect(doMenu("contas")).toEqual(["contas_vencidas", "contas_da_semana"]);
    expect(doMenu("como_usar")).toEqual([
      "como_abrir_caixa", "como_fechar_caixa", "como_retirar_colocar", "como_cadastrar_produto",
      "como_dar_desconto", "como_cancelar", "como_entrada_estoque", "como_criar_usuario", "o_que_voce_faz",
    ]);
    // Conversa: o cumprimento só pelo texto, sem botão.
    expect(perguntaDoCatalogo("cumprimento")).toMatchObject({ menu: false, assunto: "conversa" });
    expect(perguntaDoCatalogo("o_que_voce_faz").classe).toBe("conversa");
  });

  it("os outros itens do guia das telas aparecem pela busca, sem botão", () => {
    for (const id of ["como_vender", "como_relatorios", "como_assinatura", "como_delivery", "como_gestao"]) {
      expect(perguntaDoCatalogo(id), id).toMatchObject({ menu: false, assunto: "como_usar" });
    }
  });

  // Rodada 280 (TD068), ajuste 2 da revisão: a Gestão abre para quem tem
  // Configurações, Financeiro ou Relatórios, e o Gerente de fábrica a vê. A
  // pergunta pronta sobre ela pedia só Configurações, e o Gerente não a recebia.
  it("a pergunta da Gestão aparece para o Gerente de fábrica, e só para quem abre a Gestão", () => {
    const gestao = perguntaDoCatalogo("como_gestao");
    expect(PERMISSOES_DA_GESTAO).toContain(gestao.permissao);
    expect(motivoDaPerguntaFechada(gestao, { permissoes: ROLES.gerente.permissions, moduloHabilitado: () => true })).toBeNull();
    expect(motivoDaPerguntaFechada(gestao, { permissoes: ROLES.caixa.permissions, moduloHabilitado: () => true })).toBe("permissao");
  });

  it("toda pergunta de Como usar aponta para um item que existe no guia das telas", () => {
    const doGuia = new Set(ITENS_DO_GUIA.map((i) => i.id));
    for (const c of CATALOGO.filter((x) => x.assunto === "como_usar" && x.id !== "o_que_voce_faz")) {
      expect(c.guia.length, c.id).toBeGreaterThan(0);
      for (const g of c.guia) expect(doGuia.has(g), `${c.id}: ${g}`).toBe(true);
    }
  });

  it("o botão da tela de origem leva a uma rota que já existe", () => {
    for (const c of CATALOGO.filter((x) => x.destino?.rota)) expect(ROTAS_DO_APP, c.id).toContain(c.destino.rota);
  });

  it("todo rótulo, em todo período, é texto sem travessão, sem emoji e sem marcador sobrando", () => {
    for (const c of CATALOGO) {
      for (const chave of c.periodo === "usa" ? c.periodos : [null]) {
        for (const comData of [false, true]) {
          const r = rotuloDaPergunta(c, chave ? periodoDoMenu(chave, RETRATO, { comData }) : null);
          expect(r, c.id).not.toMatch(/—|\{|\}|undefined|null/);
          expect(r, c.id).not.toMatch(EMOJI);
          expect(r.endsWith("?") || c.id === "cumprimento", c.id).toBe(true);
        }
      }
    }
  });

  it("o rótulo é a pergunta como o dono fala, com o período do botão", () => {
    const vendas = perguntaDoCatalogo("vendas_total");
    expect(rotuloDaPergunta(vendas, periodoDoMenu("hoje", RETRATO))).toBe("Quanto vendi hoje?");
    expect(rotuloDaPergunta(vendas, periodoDoMenu("ontem", RETRATO, { comData: true }))).toBe("Quanto vendi ontem (19/12)?");
    expect(rotuloDaPergunta(perguntaDoCatalogo("ticket_medio"), periodoDoMenu("semana", RETRATO))).toBe("Qual o ticket médio desta semana?");
    expect(rotuloDaPergunta(perguntaDoCatalogo("comparar_periodo"), periodoDoMenu("hoje", RETRATO))).toBe("Hoje vendi mais que no último domingo?");
  });
});

describe("vocabulário do reconhecedor", () => {
  it("nenhuma palavra está em dois conceitos (a segunda lista ganharia em silêncio)", () => {
    expect(palavrasRepetidas()).toEqual([]);
  });

  it("correção (c): palavras com uso no negócio saíram da lista de outro assunto", () => {
    for (const p of ["politica", "historia", "conto", "santos", "presidente", "governo"]) {
      expect(VOCABULARIO.FORA, p).not.toContain(p);
    }
  });

  it("correção (a): quem, sem, exceto e cada mudam o sentido e não são mais ignoradas", () => {
    for (const p of ["quem", "sem", "exceto", "cada"]) expect(conceitoDaPalavra(p), p).toBe("MUDA_SENTIDO");
  });

  it("correção (b): palavra que já existe em português nunca é trocada por outra", () => {
    expect(corrigirPalavra("vencido")).not.toBe("VENDER");
    for (const p of PALAVRAS_COMUNS) expect(corrigirPalavra(p), p).toBeNull();
    // e o erro de digitação de verdade continua corrigido
    expect(corrigirPalavra("fatuei")).toBe("VENDER");
  });

  it("palavra comum nunca é palavra do vocabulário", () => {
    for (const p of PALAVRAS_COMUNS) expect(conceitoDaPalavra(p), p).toBeNull();
  });
});
