import { DIAS_HISTORICO_LOCAL } from "@/features/relatorios/regras/relatorio";
import DescontoDasTaxas from "./DescontoDasTaxas";
import QuantoVaiCair from "./QuantoVaiCair";
import "./TaxasNoFinanceiro.css";

/**
 * As taxas das maquininhas dentro do Financeiro, no computador e no celular: o
 * que elas descontam no período e quanto do que já foi vendido ainda vai cair. No
 * lugar dos números, o motivo de eles não estarem ali e o botão que resolve.
 *
 * @param {{ contas: ReturnType<typeof import("@/features/financeiro/hooks/useTaxasNoPeriodo").useTaxasNoPeriodo>, onCadastrar?: () => void, comoCadastrar: string }} p
 *   sem `onCadastrar`, `comoCadastrar` diz onde se cadastra, ou a quem pedir
 */
export default function TaxasNoFinanceiro({ contas, onCadastrar, comoCadastrar }) {
  const { estado, taxas, vaiCair, faltamVendas, abrindo, online, temCadastro, formasAtivas, rotulos, antesDasVendas, tentarDeNovo } = contas;

  if (faltamVendas && abrindo) return <p className="taxas-fin__nota">Carregando as vendas...</p>;
  if (faltamVendas) {
    return (
      <div className="taxas-fin__aviso" role="alert">
        <span>
          O sistema ainda não conseguiu buscar as vendas, então o lucro e as taxas das maquininhas não podem ser calculados
          agora. {online ? "Recarregue para buscar." : "Sem internet agora. Quando ela voltar, recarregue."}
        </span>
        <button type="button" className="taxas-fin__btn" onClick={() => window.location.reload()} disabled={!online}>Recarregar</button>
      </div>
    );
  }
  if (estado === "erro") {
    return (
      <div className="taxas-fin__aviso" role="alert">
        <span>As taxas das maquininhas não carregaram, então o lucro não pode ser calculado agora.</span>
        <button type="button" className="taxas-fin__btn" onClick={tentarDeNovo}>Tentar de novo</button>
      </div>
    );
  }
  return (
    <>
      {antesDasVendas && (
        <p className="taxas-fin__nota">
          Este período começa antes dos últimos {DIAS_HISTORICO_LOCAL} dias. O lucro e as taxas só contam as vendas dos últimos{" "}
          {DIAS_HISTORICO_LOCAL} dias, então estão incompletos.
        </p>
      )}
      {estado === "sem_acesso" && (
        <p className="taxas-fin__nota">Só o gerente e o administrador veem as taxas das maquininhas. O lucro desta tela está sem esse desconto.</p>
      )}
      {estado === "pronto" && (temCadastro || taxas.semTaxa.length > 0) && (
        <div className="taxas-fin">
          <DescontoDasTaxas taxas={taxas} temCadastro={temCadastro} formasAtivas={formasAtivas} rotulos={rotulos} onCadastrar={onCadastrar} comoCadastrar={comoCadastrar} />
          {temCadastro && <QuantoVaiCair vaiCair={vaiCair} rotulos={rotulos} />}
        </div>
      )}
    </>
  );
}
