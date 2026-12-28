import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { GUIA_DO_SISTEMA, ITENS_DO_GUIA, TITULO_DO_GUIA, ABERTURA_DO_GUIA } from "../../../../supabase/functions/_shared/guiaDoSistema.js";
import { GUIA_DO_SISTEMA as GUIA_DA_CONVERSA, INSTRUCOES_JARVAS } from "../../../../supabase/functions/_shared/conversaJarvas.ts";

// Rodada 217: o guia das telas saiu de conversaJarvas.ts para um arquivo
// compartilhado (padrão do pacoteKora.js), para a tela e a IA lerem o mesmo
// texto. O pedido à IA tem de continuar byte a byte igual ao da 216 e 221:
// os hashes abaixo eram do texto de antes da mudança (main em 26f91d0c).
// Rodada 280 (TD068), ajuste 2 da revisão: os itens "relatorios", "usuarios" e
// "gestao" mudaram de propósito (o describe do fim diz o quê), e os hashes
// passaram a ser os do texto novo. Mudou o pedido à IA: a avaliação
// (scripts/jarvas-avaliacao.mjs) e a publicação da função de borda ficam com
// quem integra, com a autorização do dono.
// Rodada 312: o item "relatorios" mudou de novo (a senha do cadeado é de quem
// tem a permissão Relatórios), e os hashes passaram a ser os do texto novo. A
// avaliação e a publicação da função de borda ficam, de novo, com quem integra.
const sha = (s) => createHash("sha256").update(s).digest("hex");

describe("guia das telas compartilhado", () => {
  it("o texto montado é byte a byte o conferido, e as instruções à IA também", () => {
    expect(sha(GUIA_DO_SISTEMA)).toBe("81aadfaf9c911f8666f714f2939720587fe5687549f1d97f923aa5b0047fca62");
    expect(sha(INSTRUCOES_JARVAS)).toBe("0b8bd68be9fc869965b007cbe62449668406057ae59ea472c178af89757faef5");
  });

  it("conversaJarvas.ts só importa o guia, não tem uma cópia", () => {
    expect(GUIA_DA_CONVERSA).toBe(GUIA_DO_SISTEMA);
  });

  it("cada item do guia tem um id estável e o texto que a tela mostra", () => {
    expect(TITULO_DO_GUIA).toBe("GUIA DAS TELAS");
    expect(ABERTURA_DO_GUIA.length).toBeGreaterThan(20);
    const ids = ITENS_DO_GUIA.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const i of ITENS_DO_GUIA) {
      expect(i.id).toMatch(/^[a-z][a-z0-9_]*$/);
      expect(i.texto.startsWith("- ")).toBe(false);
      expect(i.texto).not.toContain("—");
    }
    expect(ids).toEqual([
      "abrir_caixa", "fechar_caixa", "retirada", "vender", "cancelar_item", "cancelar_comanda", "cancelar_venda",
      "desconto", "estoque", "produtos", "relatorios", "usuarios", "assinatura", "delivery", "gestao", "painel", "jarvas",
    ]);
  });

  it("é JavaScript puro e congelado, para o Deno e o Vite lerem o mesmo arquivo", () => {
    expect(Object.isFrozen(ITENS_DO_GUIA)).toBe(true);
    expect(Object.isFrozen(ITENS_DO_GUIA[0])).toBe(true);
  });
});

// Rodada 280 (TD068), ajuste 2 da revisão: o cadeado do Relatório abre com a
// senha de outra pessoa, gerente ou administrador, só naquela visita; só o
// administrador cria, edita e exclui usuários; o Gerente abre a Gestão e vê
// nela o Financeiro, as Notas Emitidas e os Manuais, e o resto pede a permissão
// Configurações. O guia que vai à IA e responde as perguntas prontas diz isso.
describe("guia das telas, o que a rodada 280 mudou", () => {
  const item = (id) => ITENS_DO_GUIA.find((i) => i.id === id).texto;

  // Rodada 312 (decisão do dono, 2026-12-26): a senha é de um gerente ou admin
  // que tem a permissão Relatórios. Quem não tem a permissão é sempre outra
  // pessoa, então o "outra pessoa" da rodada 280 ficou dito pelo "que a tem".
  it("relatórios: a senha é de um gerente ou admin que tem a permissão, e vale só aquela visita", () => {
    expect(item("relatorios")).not.toMatch(/de quem tem/);
    expect(item("relatorios")).toMatch(/Sem a permissão, a senha de um gerente ou admin que a tem abre só aquela visita\.$/);
  });

  it("usuários: criar, editar, excluir e mudar permissões é só do administrador", () => {
    expect(item("usuarios")).toMatch(/^Usuários e permissões, só do administrador: /);
    expect(item("usuarios")).toMatch(/"\+ Novo Usuário"[^.]*"Editar" e "Excluir"/);
  });

  it("gestão: o que o Gerente vê, e que o resto pede a permissão Configurações", () => {
    expect(item("gestao")).toContain(`o Gerente vê "Financeiro", "Notas Emitidas" e "Manuais"`);
    for (const secao of ["Ficha Técnica", "Fornecedores", "Compras", "Impostos", "Notas de Entrada", "Configuração Fiscal"]) {
      expect(item("gestao"), secao).toContain(`"${secao}"`);
    }
    expect(item("gestao")).toMatch(/pedem a permissão Configurações/);
  });
});
