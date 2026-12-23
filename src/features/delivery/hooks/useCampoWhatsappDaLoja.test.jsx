// @vitest-environment jsdom
//
// Rodada 275. O campo "WhatsApp da loja" existe em três telas (aba Entrega do
// painel do delivery, aba Delivery das Configurações do computador e
// Configurações do celular), e as três usam este gancho para o campo se
// comportar igual. A regra que não pode quebrar em nenhuma delas: o número só
// vai para o banco quando a pessoa mudou o que o campo mostrava. Senão a troca
// ou o apagamento feito em outro aparelho é desfeito em silêncio (achado A-1
// da revisão de segurança da rodada 250).
import { describe, it, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useCampoWhatsappDaLoja } from "./useCampoWhatsappDaLoja";

const ERRO = "Confira o número: DDD e o número completo, como (11) 91234-5678.";

function montar(linha = { whatsapp_loja: "11987654321" }, opcoes) {
  const { result } = renderHook(() => useCampoWhatsappDaLoja());
  act(() => result.current.carregar(linha, opcoes));
  return result;
}

describe("useCampoWhatsappDaLoja, o campo WhatsApp da loja", () => {
  it("antes de ler o banco o campo está vazio e sem mudança", () => {
    const { result } = renderHook(() => useCampoWhatsappDaLoja());
    expect(result.current.valorNaTela).toBe("");
    expect(result.current.mudou).toBe(false);
    expect(result.current.erro).toBe("");
    expect(result.current.semWhatsappDaLoja).toBe(false);
  });

  it("mostra o número lido do banco com a máscara, sem mudança pendente", () => {
    const c = montar();
    expect(c.current.valorNaTela).toBe("(11) 98765-4321");
    expect(c.current.texto).toBe("11987654321");
    expect(c.current.visto).toBe("11987654321");
    expect(c.current.mudou).toBe(false);
  });

  it("loja sem número, ou sem a linha da configuração, abre com o campo vazio", () => {
    expect(montar({ whatsapp_loja: null }).current.valorNaTela).toBe("");
    expect(montar(null).current.valorNaTela).toBe("");
  });

  it("o banco ainda sem a coluna fica avisado, para a tela travar o campo", () => {
    const c = montar({ aberto: true }, { semWhatsappDaLoja: true });
    expect(c.current.semWhatsappDaLoja).toBe(true);
    expect(c.current.valorNaTela).toBe("");
  });

  it("digitar guarda só os dígitos, mostra com a máscara e marca a mudança", () => {
    const c = montar({ whatsapp_loja: null });
    act(() => c.current.digitar("(21) 99999-8888"));
    expect(c.current.texto).toBe("21999998888");
    expect(c.current.valorNaTela).toBe("(21) 99999-8888");
    expect(c.current.mudou).toBe(true);
  });

  it("o número colado com o +55, como o WhatsApp mostra, fica só com o DDD e o número", () => {
    const c = montar({ whatsapp_loja: null });
    act(() => c.current.digitar("+55 91 98765-4321"));
    expect(c.current.texto).toBe("91987654321");
    expect(c.current.valorNaTela).toBe("(91) 98765-4321");
  });

  it("o que passa de 11 dígitos aparece inteiro, sem a máscara esconder nada", () => {
    const c = montar({ whatsapp_loja: null });
    act(() => c.current.digitar("5591987654321"));
    expect(c.current.valorNaTela).toBe("5591987654321");
  });

  it("voltar ao número que o campo mostrava desfaz a mudança", () => {
    const c = montar();
    act(() => c.current.digitar("2199999888"));
    expect(c.current.mudou).toBe(true);
    act(() => c.current.digitar("(11) 98765-4321"));
    expect(c.current.mudou).toBe(false);
  });

  // Ajuste 1 da revisão da rodada 275. O teclado de telefone do celular tem o
  // "+", e quem digita o número como o WhatsApp mostra começa por ele. O campo
  // guardava só os dígitos, então o "+" sumia na mesma hora e o 55 que vinha
  // depois virava DDD: "+55 91 98765-4321" ficava "5591987654321" (recusado
  // com uma frase enganosa), e "+55 98765-4321" gravava "55987654321", um
  // número de DDD 55. Cada tecla é o que está na tela mais a tecla, como o
  // navegador manda.
  describe("o + digitado, como o WhatsApp mostra o número", () => {
    const digitarTecla = (c, teclas) => {
      for (const tecla of teclas) act(() => c.current.digitar(c.current.valorNaTela + tecla));
    };

    it("o + digitado no começo fica no campo enquanto o que vem depois ainda pode ser o 55", () => {
      const c = montar({ whatsapp_loja: null });
      digitarTecla(c, "+");
      expect(c.current.valorNaTela).toBe("+");
      digitarTecla(c, "5");
      expect(c.current.valorNaTela).toBe("+5");
      digitarTecla(c, "5 ");
      expect(c.current.valorNaTela).toBe("+55");
      expect(c.current.mudou).toBe(true);
    });

    it("chegando o resto do número, o 55 sai como no número colado, e fica o DDD e o número", () => {
      const c = montar({ whatsapp_loja: null });
      digitarTecla(c, "+55 91 98765-4321");
      expect(c.current.texto).toBe("91987654321");
      expect(c.current.valorNaTela).toBe("(91) 98765-4321");
      let r;
      act(() => { r = c.current.conferir(); });
      expect(r).toMatchObject({ ok: true, mudou: true, valor: "91987654321" });
    });

    it("o +55 digitado sem o DDD não vira um número de DDD 55: conferir recusa com a frase", () => {
      const c = montar({ whatsapp_loja: null });
      digitarTecla(c, "+55 98765-4321");
      expect(c.current.texto).toBe("987654321");
      expect(c.current.valorNaTela).not.toBe("(55) 98765-4321");
      let r;
      act(() => { r = c.current.conferir(); });
      expect(r.ok).toBe(false);
      expect(c.current.erro).toBe(ERRO);
    });

    it("o + sozinho, ou com o 55 sem o resto, não apaga o número: conferir recusa com a frase", () => {
      for (const digitado of ["+", "+5", "+55"]) {
        const c = montar();
        act(() => c.current.digitar(digitado));
        expect(c.current.valorNaTela).toBe(digitado);
        let r;
        act(() => { r = c.current.conferir(); });
        expect(r.ok).toBe(false);
        expect(c.current.erro).toBe(ERRO);
      }
    });

    // A segunda metade deste teste ("+51" virava "51") guardava o defeito do
    // ajuste da revisão: saiu, e o "+" de outro país tem o bloco dele abaixo.
    it("apagar o + deixa o campo vazio", () => {
      const c = montar({ whatsapp_loja: null });
      digitarTecla(c, "+");
      act(() => c.current.digitar(""));
      expect(c.current.valorNaTela).toBe("");
      expect(c.current.mudou).toBe(false);
    });

    it("o + no meio do número não fica", () => {
      const c = montar({ whatsapp_loja: null });
      act(() => c.current.digitar("(11) 9+"));
      expect(c.current.texto).toBe("119");
      expect(c.current.valorNaTela).toBe("(11) 9");
    });

    it("com o + à espera, a linha devolvida por outra gravação não tira o que a pessoa está digitando", () => {
      const c = montar();
      act(() => c.current.digitar("+5"));
      act(() => c.current.acompanhar({ whatsapp_loja: "21999998888" }));
      expect(c.current.valorNaTela).toBe("+5");
      expect(c.current.mudou).toBe(true);
    });

    it("o + digitado enquanto o campo gravava o vazio continua no campo, por gravar", () => {
      const c = montar();
      act(() => c.current.digitar(""));
      let r;
      act(() => { r = c.current.conferir(); });
      act(() => c.current.digitar("+"));
      act(() => c.current.gravou(r));
      expect(c.current.valorNaTela).toBe("+");
      expect(c.current.visto).toBe("");
      expect(c.current.mudou).toBe(true);
    });
  });

  // Ajuste da revisão da rodada 275. O "+" que não vinha seguido do 55 sumia,
  // e os dígitos viravam DDD: "+51 987 654 321", um celular do Peru, mostrava
  // "(51) 98765-4321" e gravava "51987654321" sem frase nenhuma, um número de
  // DDD 51 (Porto Alegre) no botão de todos os clientes. A régua só aceita
  // número do Brasil, então recusar não tira nada que pudesse ser gravado.
  describe("o + com o código de outro país", () => {
    const ERRO_DE_FORA = "Use um número do Brasil, sem o + ou com o +55: o DDD e o número, como (11) 91234-5678.";
    const digitarTecla = (c, teclas) => {
      for (const tecla of teclas) act(() => c.current.digitar(c.current.valorNaTela + tecla));
    };

    it("colado, o celular de fora do Brasil fica com o + à vista, e conferir recusa com a frase, sem nada a gravar", () => {
      for (const [colado, naTela] of [["+51 987 654 321", "+51987654321"], ["+56 9 1234 5678", "+56912345678"]]) {
        const c = montar();
        act(() => c.current.digitar(colado));
        expect(c.current.valorNaTela, colado).toBe(naTela);
        expect(c.current.mudou).toBe(true);
        let r;
        act(() => { r = c.current.conferir(); });
        expect(r, colado).toEqual({ ok: false });
        expect(c.current.erro).toBe(ERRO_DE_FORA);
      }
    });

    it("o + largo colado (U+FF0B) vale como o + comum: com +51 é recusado, com +55 tira o 55", () => {
      const c = montar();
      act(() => c.current.digitar("\uFF0B51 987 654 321"));
      expect(c.current.valorNaTela).toBe("+51987654321");
      let r;
      act(() => { r = c.current.conferir(); });
      expect(r).toEqual({ ok: false });
      expect(c.current.erro).toBe(ERRO_DE_FORA);
      const d = montar({ whatsapp_loja: null });
      act(() => d.current.digitar("\uFF0B55 91 98765-4321"));
      expect(d.current.valorNaTela).toBe("(91) 98765-4321");
    });

    it("digitado tecla por tecla, o + espera o 55 e, chegando outro código, continua à vista e é recusado", () => {
      const c = montar({ whatsapp_loja: null });
      digitarTecla(c, "+5");
      expect(c.current.valorNaTela).toBe("+5");
      digitarTecla(c, "1");
      expect(c.current.valorNaTela).toBe("+51");
      digitarTecla(c, " 987 654 321");
      expect(c.current.valorNaTela).toBe("+51987654321");
      let r;
      act(() => { r = c.current.conferir(); });
      expect(r.ok).toBe(false);
      expect(c.current.erro).toBe(ERRO_DE_FORA);
    });

    it("a frase some quando a pessoa mexe no número, como a de sempre", () => {
      const c = montar();
      act(() => c.current.digitar("+51 987 654 321"));
      act(() => c.current.conferir());
      expect(c.current.erro).toBe(ERRO_DE_FORA);
      act(() => c.current.digitar("+51 987 654 32"));
      expect(c.current.erro).toBe("");
    });

    it("com o + de outro país, a linha devolvida por outra gravação e a gravação do vazio não o tiram do campo", () => {
      const c = montar();
      act(() => c.current.digitar("+51 987 654 321"));
      act(() => c.current.acompanhar({ whatsapp_loja: "21999998888" }));
      expect(c.current.valorNaTela).toBe("+51987654321");
      expect(c.current.mudou).toBe(true);

      const d = montar();
      act(() => d.current.digitar(""));
      let r;
      act(() => { r = d.current.conferir(); });
      act(() => d.current.digitar("+51 987 654 321"));
      act(() => d.current.gravou(r));
      expect(d.current.valorNaTela).toBe("+51987654321");
      expect(d.current.visto).toBe("");
      expect(d.current.mudou).toBe(true);
    });

    // Guarda: a recusa é do "+" que está no campo, e não uma marca que fica.
    // Quem tira o "+" decide que os dígitos são DDD e número, e vê isso na
    // máscara antes de gravar.
    it("tirar o + é decisão da pessoa: sem ele, os dígitos valem como DDD e número, à vista com a máscara", () => {
      const c = montar({ whatsapp_loja: null });
      act(() => c.current.digitar("+51 987 654 321"));
      act(() => c.current.digitar("51987654321"));
      expect(c.current.valorNaTela).toBe("(51) 98765-4321");
      let r;
      act(() => { r = c.current.conferir(); });
      expect(r).toMatchObject({ ok: true, mudou: true, valor: "51987654321" });
    });
  });

  describe("conferir antes de gravar", () => {
    it("número que não existe é recusado, com a frase, e a frase some quando a pessoa digita", () => {
      const c = montar();
      act(() => c.current.digitar("1198765"));
      let r;
      act(() => { r = c.current.conferir(); });
      expect(r.ok).toBe(false);
      expect(c.current.erro).toBe(ERRO);

      act(() => c.current.digitar("11987654"));
      expect(c.current.erro).toBe("");
    });

    it("número válido que a pessoa mudou vai como dígitos", () => {
      const c = montar();
      act(() => c.current.digitar("(21) 99999-8888"));
      let r;
      act(() => { r = c.current.conferir(); });
      expect(r).toMatchObject({ ok: true, mudou: true, valor: "21999998888" });
      expect(c.current.erro).toBe("");
    });

    it("vazio é válido e vai como nulo: o botão some do cardápio", () => {
      const c = montar();
      act(() => c.current.digitar(""));
      let r;
      act(() => { r = c.current.conferir(); });
      expect(r).toMatchObject({ ok: true, mudou: true, valor: null });
    });

    it("sem mudança no campo não há o que gravar", () => {
      const c = montar();
      let r;
      act(() => { r = c.current.conferir(); });
      expect(r).toMatchObject({ ok: true, mudou: false });
    });
  });

  describe("a linha que o banco devolve numa gravação de outro campo", () => {
    it("sem mudança pendente, o campo passa a mostrar o número do banco, trocado em outro aparelho", () => {
      const c = montar();
      act(() => c.current.acompanhar({ whatsapp_loja: "21999998888" }));
      expect(c.current.valorNaTela).toBe("(21) 99999-8888");
      expect(c.current.mudou).toBe(false);
      let r;
      act(() => { r = c.current.conferir(); });
      expect(r.mudou).toBe(false);
    });

    it("sem mudança pendente, o número apagado em outro aparelho esvazia o campo, e passar por ele não o traz de volta", () => {
      const c = montar();
      act(() => c.current.acompanhar({ whatsapp_loja: null }));
      expect(c.current.valorNaTela).toBe("");
      let r;
      act(() => { r = c.current.conferir(); });
      expect(r.mudou).toBe(false);
    });

    it("com mudança pendente, o que a pessoa digitou continua no campo", () => {
      const c = montar();
      act(() => c.current.digitar("1198765"));
      act(() => c.current.conferir());
      act(() => c.current.acompanhar({ whatsapp_loja: "21999998888" }));
      expect(c.current.texto).toBe("1198765");
      expect(c.current.erro).toBe(ERRO);
      expect(c.current.mudou).toBe(true);
    });
  });

  describe("depois de gravar o próprio número", () => {
    it("o campo assume o que foi gravado e deixa de ter mudança", () => {
      const c = montar();
      act(() => c.current.digitar("(21) 99999-8888"));
      let r;
      act(() => { r = c.current.conferir(); });
      act(() => c.current.gravou(r));
      expect(c.current.visto).toBe("21999998888");
      expect(c.current.mudou).toBe(false);
    });

    it("com a linha devolvida, o campo assume o número como o banco o devolveu", () => {
      const c = montar();
      act(() => c.current.digitar("(21) 99999-8888"));
      let r;
      act(() => { r = c.current.conferir(); });
      act(() => c.current.gravou(r, { whatsapp_loja: "21999998888" }));
      expect(c.current.valorNaTela).toBe("(21) 99999-8888");
      expect(c.current.mudou).toBe(false);
    });

    it("o que a pessoa digitou enquanto gravava continua no campo, por gravar", () => {
      const c = montar();
      act(() => c.current.digitar("(21) 99999-8888"));
      let r;
      act(() => { r = c.current.conferir(); });
      act(() => c.current.digitar("(31) 99999-7777"));
      act(() => c.current.gravou(r));
      expect(c.current.texto).toBe("31999997777");
      expect(c.current.visto).toBe("21999998888");
      expect(c.current.mudou).toBe(true);
    });
  });
});
