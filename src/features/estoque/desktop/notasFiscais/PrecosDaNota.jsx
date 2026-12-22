import { LuCheck, LuTrendingDown, LuTrendingUp, LuTriangleAlert } from "react-icons/lu";
import { usePrecosDaNota } from "@/features/estoque/hooks/usePrecosDaNota";
import {
  deParaPorUnidade, precoPorUnidade, quantosPratosUsam, semMudancaQueAlteramPratos,
} from "@/features/estoque/regras/precoDoIngrediente";
import { labelEstoque } from "@/utils/conversaoUnidades";
import { fmtDt, fmtR } from "./apoio";
import "./PrecosDaNota.css";

const emLista = new Intl.ListFormat("pt-BR", { type: "conjunction" });
const quantosPratos = (n) => (n === 1 ? "1 prato" : `${n} pratos`);
const porcento = (v) => `${Math.abs(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

function textoDosUsos(n) {
  // O ingrediente digitado à mão na ficha não é ligado ao produto, então a tela
  // não pode afirmar que nenhum prato usa.
  if (n === 0) return "Nenhuma ficha técnica ligada a este produto";
  return n === 1 ? "1 prato usa" : `${n} pratos usam`;
}

function textoDoCusto({ custoAntes, custoDepois, semQuantidade }) {
  const faltam = emLista.format(semQuantidade);
  // Nenhum dos que mudam tem quantidade: a porção sai igual, e isso não é "mudou pouco".
  if (faltam && custoAntes === custoDepois) return `Custo da porção: falta a quantidade de ${faltam} na ficha para calcular`;
  const resto = faltam ? `, sem contar ${faltam}, que ${semQuantidade.length === 1 ? "está" : "estão"} sem quantidade na ficha` : "";
  if (custoAntes === null) return `Custo da porção: sem custo hoje, passa a ${fmtR(custoDepois)}${resto}`;
  if (fmtR(custoAntes) === fmtR(custoDepois)) return `Custo da porção: ${fmtR(custoAntes)}, muda menos de 1 centavo${resto}`;
  return `Custo da porção: de ${fmtR(custoAntes)} para ${fmtR(custoDepois)}${resto}`;
}

const fatorFicouUm = (unidadeNota, unidadeEstoque) =>
  `${unidadeNota ? `a nota veio em “${unidadeNota}”` : "a nota veio sem unidade"}, o estoque é em “${unidadeEstoque}” e o fator ficou 1.`;

function textoDaDuvida({ unidadeSemFator, produto }) {
  if (unidadeSemFator === null) return "Mudança grande demais, confira a quantidade e o fator desta nota.";
  return `Confira se este preço está certo: ${fatorFicouUm(unidadeSemFator, labelEstoque(produto))}`;
}

const saiuA = ({ preco, unidadeEstoque }) => `Nesta nota saiu a ${precoPorUnidade(preco, unidadeEstoque)}.`;

// Com o fator esquecido o preço pode ser o da caixa inteira: a tela pede para
// conferir em vez de afirmar, porque é dele que a pessoa tira o custo que digita.
const saiuAOuConfira = (c) => (c.unidadeNota === null
  ? saiuA(c)
  : `Além disso, ${fatorFicouUm(c.unidadeNota, c.unidadeEstoque)} Veja se ${precoPorUnidade(c.preco, c.unidadeEstoque)} está certo.`);

const TEXTO_DO_MOTIVO = {
  unidade: (c) => (c.unidade
    ? `a ficha usa “${c.unidade}” e o estoque usa “${c.unidadeEstoque}”, e o sistema não sabe converter. ${saiuAOuConfira(c)} Digite o custo na ficha.`
    : `está sem unidade na ficha. ${saiuAOuConfira(c)} Escolha a unidade e confira o custo.`),
  custo: (c) => `o custo ficaria muito diferente do que está na ficha. ${saiuA(c)} Veja se a unidade “${c.unidade}” e o custo estão certos.`,
  fator: ({ unidadeNota, unidadeEstoque, preco }) =>
    `${fatorFicouUm(unidadeNota, unidadeEstoque)} Veja se ${precoPorUnidade(preco, unidadeEstoque)} está certo e digite o custo na ficha.`,
  preco: (c) => `o preço desta nota parece errado. ${saiuA(c)} Confira a quantidade e o fator de conversão da nota antes de mudar o custo.`,
};

function fraseDasAntigas(antigas) {
  const nomes = emLista.format(antigas.map((i) => i.produto.name));
  return antigas.length === 1
    ? `${nomes} já tem compra mais recente que esta nota, de ${fmtDt(antigas[0].dataMaisRecente)}, por isso o custo continua o mesmo.`
    : `${nomes} já têm compra mais recente que esta nota, por isso o custo continua o mesmo.`;
}

/**
 * O que mudou de preço na nota que acabou de entrar, com o custo dos pratos
 * antes e depois (rodada 233). A nota já está gravada: nada aqui a desfaz.
 */
export default function PrecosDaNota({ notaId, itens, onFichasAtualizadas, onGravando, onAbrirFichas }) {
  const {
    comparacao, falhou, comparar, desmarcados, alternarPrato, marcados, atualizar, gravando, erroAoGravar, resultado,
  } = usePrecosDaNota({ notaId, itens, onFichasAtualizadas, onGravando });

  if (falhou) {
    return (
      <div role="status" className="precos-nota__recado">
        <p>A nota foi importada normalmente, só não deu para comparar os preços agora.</p>
        <button type="button" onClick={comparar} className="precos-nota__btn-leve">Comparar de novo</button>
      </div>
    );
  }
  if (!comparacao) return <p role="status" className="precos-nota__recado">Comparando os preços desta nota com a última compra...</p>;

  const { precos, fichas, pratos, conferir } = comparacao;
  const mudaram = precos.filter((i) => i.situacao === "subiu" || i.situacao === "baixou");
  const antigas = precos.filter((i) => i.situacao === "antiga");
  const semMudanca = semMudancaQueAlteramPratos(precos, pratos);
  const pratosEmDia = pratos.length === 0 && conferir.length === 0 && mudaram.some((i) => quantosPratosUsam(fichas, i.produto.id) > 0);
  // Abrir a Ficha Técnica tira este quadro da tela, e a lista não volta.
  const faltaAtualizar = marcados.length > 0 && !resultado;
  const temQuadro = mudaram.length > 0 || pratos.length > 0 || conferir.length > 0;

  if (!temQuadro) {
    const atuais = precos.length - antigas.length;
    const soPrimeiras = precos.every((i) => i.situacao !== "igual");
    return (
      <>
        {atuais > 0 && (
          <p className="precos-nota__recado">
            {soPrimeiras ? "Primeira compra lançada destes produtos, ainda não há preço anterior para comparar." : "Nenhum preço mudou desde a última compra."}
          </p>
        )}
        {antigas.length > 0 && <p className="precos-nota__recado">{fraseDasAntigas(antigas)}</p>}
      </>
    );
  }

  return (
    <section className="precos-nota">
      <h3 className="precos-nota__titulo">
        {mudaram.length > 0 ? "O que mudou de preço nesta nota" : "Custo dos pratos com o preço desta nota"}
      </h3>
      <p className="precos-nota__ajuda">Valores da nota, sem frete, impostos e descontos.</p>

      {mudaram.length > 0 && (
        <ul className="precos-nota__lista">
          {mudaram.map((i) => {
            const subiu = i.situacao === "subiu";
            const Icone = subiu ? LuTrendingUp : LuTrendingDown;
            return (
              <li key={i.produto.id} className="precos-nota__linha">
                <div className="precos-nota__texto">
                  <div className="precos-nota__nome">{i.produto.name}</div>
                  <div className="precos-nota__valor">{deParaPorUnidade(i.precoAntes, i.precoAgora, labelEstoque(i.produto))}</div>
                  {i.duvida && <div className="precos-nota__ajuda">{textoDaDuvida(i)}</div>}
                </div>
                <div className="precos-nota__lado">
                  <span className={`precos-nota__variacao precos-nota__variacao--${i.situacao}`}>
                    <Icone size={15} aria-hidden="true" /> <span>{subiu ? "Subiu" : "Baixou"} {porcento(i.variacao)}</span>
                  </span>
                  <span className="precos-nota__usos">{textoDosUsos(quantosPratosUsam(fichas, i.produto.id))}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {semMudanca.length > 0 && !resultado && (
        <>
          {mudaram.length > 0 && <h4 className="precos-nota__subtitulo">Preço ainda diferente na ficha técnica</h4>}
          <ul className="precos-nota__lista">
            {semMudanca.map((i) => (
              <li key={i.produto.id} className="precos-nota__linha">
                <div className="precos-nota__texto">
                  <div className="precos-nota__nome">{i.produto.name}</div>
                  <div className="precos-nota__valor">{precoPorUnidade(i.precoAgora, labelEstoque(i.produto))}</div>
                </div>
                <div className="precos-nota__lado">
                  <span className="precos-nota__valor">{i.situacao === "primeira" ? "Primeira compra lançada" : "Mesmo preço da última compra"}</span>
                  <span className="precos-nota__usos">{textoDosUsos(quantosPratosUsam(fichas, i.produto.id))}</span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {antigas.length > 0 && <p className="precos-nota__ajuda">{fraseDasAntigas(antigas)}</p>}

      {pratosEmDia && <p className="precos-nota__ajuda">O custo dos pratos já está com esse preço.</p>}

      {pratos.length > 0 && !resultado && (
        <div className="precos-nota__bloco">
          <h4 className="precos-nota__subtitulo">{pratos.length === 1 ? "Prato que muda de custo" : "Pratos que mudam de custo"}</h4>
          <p className="precos-nota__ajuda">Só o custo na ficha técnica muda, o preço de venda continua o mesmo. Desmarque o prato que não quer mudar.</p>
          <div className="precos-nota__lista">
            {pratos.map((p) => (
              <label key={p.fichaId} className="precos-nota__prato">
                <input
                  type="checkbox" className="precos-nota__caixa" disabled={gravando}
                  checked={!desmarcados.has(p.fichaId)} onChange={() => alternarPrato(p.fichaId)}
                />
                <span className="precos-nota__texto">
                  <span className="precos-nota__nome">{p.nome}</span>{" "}
                  <span className="precos-nota__valor">{textoDoCusto(p)}</span>
                </span>
              </label>
            ))}
          </div>
          {erroAoGravar && (
            <p role="alert" className="precos-nota__erro">Não deu para atualizar o custo dos pratos. Confira a conexão e tente de novo.</p>
          )}
          <button type="button" onClick={atualizar} disabled={gravando || marcados.length === 0} className="precos-nota__btn">
            {gravando ? "Atualizando..." : `Atualizar o custo ${pratos.length === 1 ? "desse prato" : "desses pratos"}`}
          </button>
        </div>
      )}

      {resultado && (
        <div role="status" className="precos-nota__bloco">
          {resultado.atualizados.length > 0 && (
            <p className="precos-nota__sucesso">
              <LuCheck size={18} aria-hidden="true" />{" "}
              <span>Custo de {quantosPratos(resultado.atualizados.length)} atualizado.</span>
            </p>
          )}
          {resultado.deFora.length > 0 && (
            <p className="precos-nota__ajuda">
              {resultado.deFora.length === 1 ? "A ficha de" : "As fichas de"} {emLista.format(resultado.deFora)}{" "}
              {resultado.deFora.length === 1 ? "mudou" : "mudaram"} em outro aparelho enquanto você conferia, e o custo mudado lá ficou como estava.
            </p>
          )}
        </div>
      )}

      {conferir.length > 0 && (
        <div className="precos-nota__bloco precos-nota__bloco--conferir">
          <h4 className="precos-nota__subtitulo"><LuTriangleAlert size={16} aria-hidden="true" /> Confira antes, estes não mudam sozinhos</h4>
          <ul className="precos-nota__avisos">
            {conferir.map((c) => (
              <li key={`${c.ingrediente}-${c.motivo}-${c.unidade}`}>
                <strong>{c.ingrediente}</strong> em {emLista.format(c.pratos)}: <span>{TEXTO_DO_MOTIVO[c.motivo](c)}</span>
              </li>
            ))}
          </ul>
          {onAbrirFichas && (
            <>
              {faltaAtualizar && (
                <p className="precos-nota__ajuda">
                  Primeiro atualize {marcados.length === 1 ? "o prato marcado" : "os pratos marcados"} acima, ou desmarque. Abrir a Ficha Técnica fecha esta lista.
                </p>
              )}
              <button type="button" onClick={onAbrirFichas} disabled={faltaAtualizar} className="precos-nota__btn-leve">Abrir Ficha Técnica</button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
