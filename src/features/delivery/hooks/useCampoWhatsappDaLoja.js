import { useCallback, useState } from "react";
import {
  validarWhatsappDaLoja, digitosDoWhatsappDaLoja, mostrarWhatsappDaLoja, ERRO_WHATSAPP_DA_LOJA,
} from "@/features/delivery/regras/admin";
import { apenasDigitosTelefone } from "@/lib/telefone";

/**
 * Lê o que está no campo depois de uma tecla ou de colar.
 *
 * O "+" digitado no começo fica enquanto o que vem depois dele ainda pode ser
 * o 55 do Brasil (nada, "5" ou "55"): `ddiPendente`, e o campo mostra o "+"
 * e esses dígitos crus. Quando chega o resto do número, a regra do colado
 * (`digitosDoWhatsappDaLoja`) tira o 55, porque ele veio escrito com o "+".
 *
 * Sem isto o "+" sumia na mesma tecla (o campo mostra só a máscara dos
 * dígitos), e o 55 que vinha depois virava DDD: "+55 91 98765-4321" digitado
 * ficava "5591987654321", e "+55 98765-4321" gravava "55987654321", um número
 * de DDD 55 no botão de todos os clientes (ajuste 1 da revisão da rodada 275).
 * O teclado de telefone do celular oferece o "+"; o do computador também tem.
 *
 * @param {string} valor - o que o navegador mandou: o que estava na tela mais a tecla
 * @returns {{texto: string, ddiPendente: boolean}}
 */
function lerDoCampo(valor) {
  const bruto = String(valor ?? "");
  const digitos = apenasDigitosTelefone(bruto);
  if (/^\D*\+/.test(bruto) && "55".startsWith(digitos)) return { texto: digitos, ddiPendente: true };
  return { texto: digitosDoWhatsappDaLoja(bruto), ddiPendente: false };
}

/**
 * O campo "WhatsApp da loja": o número do botão "Falar com a loja no WhatsApp"
 * do cardápio online (rodada 250). Ele aparece em três telas (a aba Entrega do
 * painel do delivery, a aba Delivery das Configurações do computador e a seção
 * Delivery das Configurações do celular), e as três usam este gancho, para o
 * campo se comportar igual em todas (rodada 275). Cada tela decide QUANDO
 * gravar (a aba Entrega ao sair do campo, as Configurações no botão Salvar);
 * o que gravar, e se há o que gravar, é daqui.
 *
 * O campo guarda:
 * - `texto`: o que está no campo, só os dígitos (a máscara é só para mostrar);
 * - `visto`: o número do banco que o campo mostrou por último (o lido ao abrir,
 *   o que ele mesmo gravou, ou o que outra gravação da tela trouxe);
 * - `ddiPendente`: o "+" digitado no começo, à espera do 55 (`lerDoCampo`).
 *   Enquanto ele está lá, o campo mostra o "+", conta como mudança e não é um
 *   número: conferir recusa com a frase de sempre, em vez de gravar vazio.
 *
 * A regra que não pode quebrar: o número só vai para o banco quando a pessoa
 * mudou o que o campo mostrava (`texto` diferente de `visto`). Comparar com a
 * cópia lida ao abrir a tela regravava o número velho por cima do que outro
 * aparelho tinha posto, ou trazia de volta o número apagado lá, e o botão de
 * todos os clientes abria a conversa errada (achado A-1 da revisão de
 * segurança da rodada 250).
 *
 * As regras puras (validação, leitura do que foi colado, máscara) moram em
 * `regras/admin.js`, com teste.
 *
 * @returns {{
 *   texto: string, visto: string, valorNaTela: string, mudou: boolean,
 *   erro: string, semWhatsappDaLoja: boolean,
 *   carregar: (linha: object|null, opcoes?: {semWhatsappDaLoja?: boolean}) => void,
 *   acompanhar: (linha: object|null) => void,
 *   digitar: (valor: string) => void,
 *   conferir: () => ({ok: false} | {ok: true, mudou: boolean, valor: string|null, texto: string}),
 *   gravou: (conferido: {valor: string|null, texto: string}, linha?: object|null) => void,
 * }}
 */
export function useCampoWhatsappDaLoja() {
  const [campo, setCampo] = useState({ texto: "", visto: "", ddiPendente: false });
  const [erro, setErro] = useState("");
  // O banco ainda sem a coluna (antes da 20270308): a tela trava o campo e diz
  // por quê, em vez de aceitar o número e falhar ao gravar.
  const [semWhatsappDaLoja, setSemWhatsappDaLoja] = useState(false);

  // A leitura ao abrir a tela. `semWhatsappDaLoja` vem de carregarConfigDelivery.
  const carregar = useCallback((linha, { semWhatsappDaLoja: semColuna = false } = {}) => {
    const doBanco = linha?.whatsapp_loja || "";
    setCampo({ texto: doBanco, visto: doBanco, ddiPendente: false });
    setErro("");
    setSemWhatsappDaLoja(!!semColuna);
  }, []);

  // A linha que o banco devolveu numa gravação da tela, de qualquer campo. O
  // número vem nela como o banco tem agora, e outro aparelho pode ter trocado
  // ou apagado: o campo acompanha, a não ser que a pessoa esteja no meio de uma
  // mudança nele, que continua dela. A atualização é funcional, para não
  // decidir com uma cópia velha do campo quando a gravação volta depois de a
  // pessoa ter digitado.
  const acompanhar = useCallback((linha) => {
    const doBanco = linha?.whatsapp_loja || "";
    setCampo((c) => (!c.ddiPendente && c.texto === c.visto ? { texto: doBanco, visto: doBanco, ddiPendente: false } : c));
  }, []);

  // O que a pessoa digitou ou colou. Sem corte (ajuste 1 da revisão da rodada
  // 250): o +55 colado sai, o resto fica inteiro à vista, e a validação recusa
  // o que não for um número. O "+" digitado espera o 55 (`lerDoCampo`). A frase
  // de erro some enquanto a pessoa corrige.
  const digitar = useCallback((valor) => {
    const lido = lerDoCampo(valor);
    setCampo((c) => ({ ...c, ...lido }));
    setErro("");
  }, []);

  // Confere o que está no campo antes de gravar. Número que não existe põe a
  // frase embaixo do campo e não grava; vazio é válido e vai como nulo (o botão
  // some do cardápio). `mudou` diz se há o que gravar: só a mudança que a
  // pessoa fez no número que o campo mostrava conta.
  const conferir = () => {
    // O "+" ainda à espera do 55 não é um número, e o campo não está vazio:
    // gravar vazio apagaria o número que a pessoa está digitando.
    const r = campo.ddiPendente ? { ok: false, erro: ERRO_WHATSAPP_DA_LOJA } : validarWhatsappDaLoja(campo.texto);
    if (!r.ok) { setErro(r.erro); return { ok: false }; }
    setErro("");
    return { ok: true, mudou: (r.valor ?? "") !== campo.visto, valor: r.valor, texto: campo.texto };
  };

  // Depois de gravar o próprio número: o campo assume o que foi gravado (a
  // linha que o banco devolveu, quando a tela a tem). Se a pessoa digitou mais
  // enquanto a gravação ia e voltava, o que ela digitou fica no campo, por gravar.
  const gravou = (conferido, linha) => {
    const temNaLinha = linha && Object.prototype.hasOwnProperty.call(linha, "whatsapp_loja");
    const gravado = temNaLinha ? linha.whatsapp_loja || "" : conferido.valor ?? "";
    setCampo((c) => (
      !c.ddiPendente && c.texto === conferido.texto
        ? { texto: gravado, visto: gravado, ddiPendente: false }
        : { ...c, visto: gravado }
    ));
  };

  return {
    texto: campo.texto,
    visto: campo.visto,
    valorNaTela: campo.ddiPendente ? `+${campo.texto}` : mostrarWhatsappDaLoja(campo.texto),
    mudou: campo.ddiPendente || campo.texto !== campo.visto,
    erro,
    semWhatsappDaLoja,
    carregar,
    acompanhar,
    digitar,
    conferir,
    gravou,
  };
}
