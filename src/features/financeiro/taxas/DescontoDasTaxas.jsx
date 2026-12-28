import { useState } from "react";
import { LuChevronDown, LuPercent } from "react-icons/lu";
import { formatarTaxa } from "@/features/financeiro/regras/cadastroTaxa";
import { listaEmFrase } from "@/features/financeiro/regras/taxas";
import { formatarReais } from "@/lib/dinheiro";
import { rotuloDiaBR } from "@/utils/datas";
import { rotuloMetodo } from "@/utils/pagamentos";

const somar = (lista) => lista.reduce((s, { vendido }) => s + vendido, 0);

/**
 * Quanto as maquininhas descontam das vendas do período, sempre dito como
 * estimativa, com o detalhe por forma de pagamento ao tocar. A forma sem taxa
 * aparece pelo nome, fora do detalhe, porque é ela que deixa o lucro maior do que
 * o real. Sem nenhuma taxa cadastrada não há detalhe para abrir, e a forma que saiu
 * das ativas também aparece direto.
 */
export default function DescontoDasTaxas({ taxas, temCadastro, formasAtivas, rotulos, mostraLucro, onCadastrar, comoCadastrar }) {
  const [aberto, setAberto] = useState(false);
  const nome = (metodo) => rotuloMetodo(metodo, rotulos);
  const deAntes = taxas.semTaxa.filter((s) => s.valeDesde);
  const semCadastro = taxas.semTaxa.filter((s) => !s.valeDesde && formasAtivas.includes(s.metodo));
  const foraDasAtivas = taxas.semTaxa.filter((s) => !s.valeDesde && !formasAtivas.includes(s.metodo)).map((s) => (
    <p key={s.metodo} className="taxas-fin__nota">
      {nome(s.metodo)}, com {formatarReais(s.vendido)} em vendas, não está mais nas formas de pagamento ativas e conta sem desconto.
    </p>
  ));

  return (
    <section className="taxas-fin__bloco" aria-label="Taxas das maquininhas (estimativa)">
      <div className="taxas-fin__topo">
        <LuPercent aria-hidden="true" />
        <span className="taxas-fin__titulo">Taxas das maquininhas (estimativa)</span>
        {temCadastro && <strong className="taxas-fin__total">{formatarReais(taxas.desconto)}</strong>}
      </div>

      {semCadastro.length > 0 && (
        <div className="taxas-fin__falta">
          <span>
            Sem taxa cadastrada: {listaEmFrase(semCadastro.map((s) => nome(s.metodo)))}. Estas vendas, de {formatarReais(somar(semCadastro))}, contam sem desconto.
            {!onCadastrar && ` ${comoCadastrar}`}
          </span>
          {onCadastrar && <button type="button" className="taxas-fin__btn" onClick={onCadastrar}>Cadastrar taxas</button>}
        </div>
      )}

      {!temCadastro && foraDasAtivas}
      {temCadastro && (
        <button type="button" className="taxas-fin__abrir" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
          {aberto ? "Fechar o detalhe" : "Ver por forma de pagamento"} <LuChevronDown aria-hidden="true" />
        </button>
      )}
      {temCadastro && aberto && (
        <>
          {taxas.linhas.length === 0 && <p className="taxas-fin__nota">Nenhuma venda com taxa neste período.</p>}
          <ul className="taxas-fin__linhas">
            {taxas.linhas.map((l) => (
              <li key={`${l.metodo} ${l.taxa}`}>
                <span className="taxas-fin__forma">{nome(l.metodo)}</span>
                <span className="taxas-fin__detalhe">Vendido {formatarReais(l.vendido)}, taxa de {formatarTaxa(l.taxa)}</span>
                <strong>{formatarReais(l.desconto)}</strong>
              </li>
            ))}
          </ul>
          {deAntes.map((s) => (
            <p key={s.metodo} className="taxas-fin__nota">
              As vendas de {nome(s.metodo)} de antes de {rotuloDiaBR(s.valeDesde)}, de {formatarReais(s.vendido)}, contam sem desconto, porque a taxa só vale desse dia em diante.
            </p>
          ))}
          {foraDasAtivas}
          <p className="taxas-fin__nota">
            É uma estimativa, feita com a taxa que você cadastrou. Venda parcelada costuma ter taxa maior, e aqui conta como à
            vista.{mostraLucro && " Se a taxa também é lançada como despesa, ela sai do lucro duas vezes."}
          </p>
        </>
      )}
    </section>
  );
}
