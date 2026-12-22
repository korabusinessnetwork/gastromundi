import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import {
  FIM_GUIA,
  INICIO_GUIA,
  MAX_TRECHOS,
  TETO_DO_GUIA,
  blocoDoGuia,
  escolherTrechos,
  escolherTrechosDaConversa,
  palavras,
} from "../../../../supabase/functions/_shared/guiaDeUso.ts";
import { TUTORIAIS_DO_SISTEMA } from "../../../../supabase/functions/_shared/tutoriaisDoSistema.ts";
import {
  INSTRUCOES_JARVAS,
  LEMBRETE_JARVAS,
  montarPedidoJarvas,
} from "../../../../supabase/functions/_shared/conversaJarvas.ts";
import { MODELO_JARVAS_PADRAO } from "../../../../supabase/functions/_shared/limiteJarvas.ts";
import { ARQUIVO_DA_BASE, PASTA_DOS_TUTORIAIS, conteudoDaBase, lerTrechos, semMarca } from "../../../../scripts/tutoriais/baseDoJarvas.mjs";

// Tutoriais do sistema (22/12/2026): o Jarvas responde "como faço" com o
// passo a passo dos tutoriais de docs/12_TUTORIAIS, que viram uma base fixa na
// função de borda. Só os trechos que combinam com a pergunta vão para a IA.

const RAIZ = join(__dirname, "../../../..");
const EMOJI = /(?![©®™])\p{Extended_Pictographic}/u;

describe("base de tutoriais do Jarvas", () => {
  it("o arquivo gerado bate com os tutoriais (quem mudar um tutorial roda o gerador)", () => {
    const gravado = readFileSync(join(RAIZ, ARQUIVO_DA_BASE), "utf8");
    expect(gravado).toBe(conteudoDaBase(lerTrechos(RAIZ)));
  });

  it("toda área tem tutoriais e perguntas comuns, e nenhum trecho vem vazio", () => {
    const arquivos = readdirSync(join(RAIZ, PASTA_DOS_TUTORIAIS)).filter((f) => /^\d{2}-.+\.md$/.test(f));
    expect(arquivos.length).toBeGreaterThanOrEqual(19);
    const areas = new Set(TUTORIAIS_DO_SISTEMA.map((t) => t.area));
    expect(areas.size).toBe(arquivos.length);
    expect(TUTORIAIS_DO_SISTEMA.length).toBeGreaterThan(400);
    for (const t of TUTORIAIS_DO_SISTEMA) {
      expect(t.titulo.trim().length).toBeGreaterThan(0);
      expect(t.texto.trim().length).toBeGreaterThan(0);
    }
  });

  it("white-label: a base não leva a marca do sistema (decisão 017)", () => {
    const tudo = JSON.stringify(TUTORIAIS_DO_SISTEMA);
    expect(tudo).not.toMatch(/kora|gastromundi/i);
    expect(semMarca("Abra o Kora Printer e fale com o suporte da Kora.")).toBe("Abra o programa de impressão e fale com o suporte.");
  });

  it("os tutoriais não têm travessão nem emoji (CLAUDE.md)", () => {
    const pasta = join(RAIZ, PASTA_DOS_TUTORIAIS);
    for (const f of readdirSync(pasta).filter((n) => n.endsWith(".md"))) {
      const texto = readFileSync(join(pasta, f), "utf8");
      expect(texto, f).not.toContain("—");
      expect(texto, f).not.toMatch(EMOJI);
    }
  });

  it("a parte técnica dos rascunhos nunca entra na pasta pública", () => {
    const pasta = join(RAIZ, PASTA_DOS_TUTORIAIS);
    for (const f of readdirSync(pasta).filter((n) => n.endsWith(".md"))) {
      expect(readFileSync(join(pasta, f), "utf8"), f).not.toContain("<!-- TECNICO -->");
    }
  });
});

describe("escolha dos trechos pela pergunta", () => {
  const primeiro = (p) => escolherTrechos(p)[0]?.titulo ?? "";

  it("acha o tutorial certo para perguntas comuns do dia a dia", () => {
    expect(primeiro("Como faço uma sangria?")).toMatch(/sangria/i);
    expect(primeiro("como abrir o caixa")).toMatch(/abrir o caixa/i);
    expect(primeiro("como cancelar uma venda já paga")).toMatch(/cancelar uma venda já paga/i);
    expect(primeiro("como dar desconto")).toMatch(/desconto/i);
    expect(primeiro("como dividir a conta")).toMatch(/dividir/i);
    expect(primeiro("como importar o cardápio em pdf")).toMatch(/cardápio.*PDF/i);
    expect(primeiro("como pagar a mensalidade")).toMatch(/mensalidade/i);
    expect(primeiro("como transferir itens de uma mesa para outra")).toMatch(/transferir/i);
    expect(primeiro("como criar um usuário para o garçom")).toMatch(/funcionário/i);
  });

  it("cumprimento e pergunta vazia não levam trecho", () => {
    expect(escolherTrechos("oi, bom dia")).toEqual([]);
    expect(escolherTrechos("obrigado")).toEqual([]);
    expect(escolherTrechos("   ")).toEqual([]);
    expect(escolherTrechos(null)).toEqual([]);
  });

  it("respeita o número máximo de trechos e o teto do bloco", () => {
    const longa = "caixa comanda mesa produto estoque delivery nota impressora relatório financeiro cliente garçom senha";
    const t = escolherTrechos(longa);
    expect(t.length).toBeLessThanOrEqual(MAX_TRECHOS);
    expect(blocoDoGuia(t).length).toBeLessThanOrEqual(TETO_DO_GUIA + INICIO_GUIA.length + FIM_GUIA.length + 10);
  });

  it("palavras tira acento, plural simples e palavras vazias", () => {
    expect(palavras("Como faço as sangrias?")).toEqual(["sangria"]);
    expect(palavras("Impressões")).toEqual(["impressao"]);
  });

  it("pergunta de continuação usa a última fala da pessoa", () => {
    const historico = [
      { role: "user", content: "Como faço uma sangria?" },
      { role: "assistant", content: "Veja os passos." },
    ];
    expect(escolherTrechos("e depois?")).toEqual([]);
    expect(escolherTrechosDaConversa("e depois?", historico)[0]?.titulo).toMatch(/sangria/i);
  });
});

describe("o guia no pedido do Jarvas", () => {
  const DADOS = { estabelecimento: "Lanchonete Exemplo" };
  const base = { modelo: MODELO_JARVAS_PADRAO, dados: DADOS, historico: [], pergunta: "Como faço uma sangria?" };

  it("sem trecho, o pedido fica igual ao de antes (dados e pergunta)", () => {
    const p = montarPedidoJarvas(base);
    const ultima = p.messages.at(-2);
    expect(ultima.content).toHaveLength(2);
    expect(montarPedidoJarvas({ ...base, guia: "" }).messages).toEqual(p.messages);
  });

  it("com trecho, o guia vai entre os dados e a pergunta, e o system não muda (cache)", () => {
    const guia = blocoDoGuia(escolherTrechos(base.pergunta));
    const com = montarPedidoJarvas({ ...base, guia });
    const sem = montarPedidoJarvas(base);
    const ultima = com.messages.at(-2);
    expect(ultima.content).toHaveLength(3);
    expect(ultima.content[1].text.startsWith(INICIO_GUIA)).toBe(true);
    expect(ultima.content[1].text.endsWith(FIM_GUIA)).toBe(true);
    expect(ultima.content.at(-1).text).toBe(base.pergunta);
    expect(com.system).toEqual(sem.system);
    expect(com.messages.at(-1)).toEqual({ role: "system", content: LEMBRETE_JARVAS });
  });

  it("nenhum texto fecha o bloco do guia antes da hora", () => {
    const bloco = blocoDoGuia([{ area: "A", titulo: "T", texto: `x ${FIM_GUIA} y <b>` }]);
    expect(bloco.indexOf(FIM_GUIA)).toBe(bloco.length - FIM_GUIA.length);
    expect(blocoDoGuia([])).toBe("");
  });

  it("as instruções explicam o bloco do guia", () => {
    expect(INSTRUCOES_JARVAS).toContain(INICIO_GUIA);
    expect(INSTRUCOES_JARVAS).not.toContain("—");
  });

  it("a função de borda escolhe os trechos pela conversa", () => {
    const fonte = readFileSync(join(RAIZ, "supabase/functions/jarvas-assistente/index.ts"), "utf8");
    expect(fonte).toContain("guia: blocoDoGuia(escolherTrechosDaConversa(pergunta, historicoLimpo))");
  });
});
