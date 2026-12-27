import { forwardRef, useId, useState } from "react";
import { fraseDoValorPerdido, lerValorDigitado, mesmoValor, textoParaEditar, valorGuardado } from "@/lib/dinheiroDigitado";
import "./CampoDinheiro.css";

const padrao = (campo, aviso) => <>{campo}{aviso}</>;

/**
 * O campo de dinheiro do sistema inteiro (rodada 330, TD096). Também serve ao
 * percentual com casas (`percentual`).
 *
 * É texto com o teclado de números (`inputMode="decimal"`), e não o campo de
 * número do navegador, que com a interface em inglês descartava a vírgula:
 * "8,50" virava 850, sem aviso. O que a pessoa digita é lido por
 * `lerValorDigitado` (vírgula ou ponto, "1.234,56"), e a tela recebe o número.
 *
 * - `valor`: o que a tela guarda: número, texto como o banco devolve ("32.50"),
 *   ou vazio (`null`, `""`).
 * - `onValor(v)`: a cada tecla, o número lido; `null` com o campo vazio; `NaN`
 *   quando o texto não dá para entender. Com NaN a tela não grava: a frase do
 *   porquê já está junto do campo.
 * - `casas`: quantas casas depois da vírgula (2; o custo de 1 grama usa 6).
 * - `children(campo, aviso)`: opcional, para a tela pôr a frase onde ela cabe
 *   (debaixo da linha inteira, fora da moldura do "R$"). Sem ele, a frase vem
 *   logo depois do campo.
 *
 * O texto digitado fica como está enquanto a tela guarda o mesmo valor; quando
 * a tela muda o valor por fora (limpar, preencher a sugestão), o campo mostra o
 * novo, com vírgula. Ao sair do campo, o valor lido aparece como vai ser gravado
 * ("8.5" vira "8,50"), para a pessoa ver o que o sistema entendeu.
 *
 * A pergunta do ponto ("1.234": mil ou um real e pouco?) só aparece quando a
 * pessoa sai do campo ou aperta Enter: quem digita "1.234,56" tecla a tecla
 * passa por "1.234", e a frase aparecia e era anunciada no meio da digitação
 * (ajuste 3 da revisão da rodada 330). Enquanto isso a tela recebe NaN, e nada
 * grava; as outras recusas continuam na hora.
 *
 * Campo vazio com a tela guardando NaN: o campo saiu de cena e voltou (troca de
 * aba, "Vender também avulso" desligado e ligado) e o texto que não era valor se
 * perdeu. A tela continua sem gravar, então a frase diz para digitar de novo
 * (ajuste 1 da revisão da rodada 330); antes o campo voltava vazio e sem frase
 * nenhuma. Para deixar o campo vazio, a pessoa digita e apaga: apagar um campo
 * que já está vazio não muda nada.
 */
const CampoDinheiro = forwardRef(function CampoDinheiro(
  { valor, onValor, casas = 2, percentual = false, children = padrao, onBlur, onKeyDown, inputMode = "decimal", ...resto },
  ref,
) {
  const opcoes = { casas, percentual };
  const [texto, setTexto] = useState(() => textoParaEditar(valor, opcoes));
  const [visto, setVisto] = useState(valor);
  // A pessoa saiu do campo (ou apertou Enter) depois da última tecla: só então
  // a pergunta do ponto aparece.
  const [saiu, setSaiu] = useState(false);
  const idAviso = useId();

  const leitura = lerValorDigitado(texto, opcoes);
  const lido = leitura.vazio ? null : leitura.erro ? Number.NaN : leitura.valor;

  // A tela mudou o valor por fora: o campo mostra o novo. Se é o mesmo que o
  // texto já diz (a tela só guardou o que o campo entregou), o texto fica.
  if (!mesmoValor(valor, visto)) {
    setVisto(valor);
    if (!mesmoValor(valor, lido)) setTexto(textoParaEditar(valor, opcoes));
  }

  const aoDigitar = (e) => {
    const novo = e.target.value;
    setTexto(novo);
    setSaiu(false);
    const l = lerValorDigitado(novo, opcoes);
    onValor?.(l.vazio ? null : l.erro ? Number.NaN : l.valor);
  };

  const aoSair = (e) => {
    if (leitura.erro === null && !leitura.vazio) setTexto(textoParaEditar(leitura.valor, opcoes));
    setSaiu(true);
    onBlur?.(e);
  };

  const aoTeclar = (e) => {
    if (e.key === "Enter") setSaiu(true);
    onKeyDown?.(e);
  };

  const valorPerdido = leitura.vazio && Number.isNaN(valorGuardado(valor, opcoes));
  const erroVisivel = leitura.duvida && !saiu ? null : leitura.erro;
  const fraseDoAviso = erroVisivel ?? (valorPerdido ? fraseDoValorPerdido(opcoes) : null);
  const comAviso = Boolean(fraseDoAviso);
  const descritoPor = [resto["aria-describedby"], comAviso ? idAviso : null].filter(Boolean).join(" ") || undefined;

  const campo = (
    <input
      {...resto}
      ref={ref}
      type="text"
      inputMode={inputMode}
      autoComplete="off"
      value={texto}
      onChange={aoDigitar}
      onBlur={aoSair}
      onKeyDown={aoTeclar}
      aria-invalid={comAviso ? true : resto["aria-invalid"]}
      aria-describedby={descritoPor}
    />
  );
  const aviso = comAviso ? (
    <span id={idAviso} role="alert" className="campo-dinheiro__aviso">{fraseDoAviso}</span>
  ) : null;

  return children(campo, aviso);
});

export default CampoDinheiro;
