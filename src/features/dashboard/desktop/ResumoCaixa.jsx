import { formatarReais } from "@/lib/dinheiro";
import "./ResumoCaixa.css";

// Caixa aberto ou fechado, desde quando, e quanto há em dinheiro na gaveta.
export default function ResumoCaixa({ caixa }) {
  const desde = caixa.abertoEm ? new Date(caixa.abertoEm) : null;
  const quando = desde && !Number.isNaN(desde.getTime())
    ? `desde ${desde.toLocaleDateString("pt-BR") === new Date().toLocaleDateString("pt-BR") ? "hoje" : desde.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} às ${desde.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
    : "";
  return (
    <div className="resumo-caixa">
      <div className="resumo-caixa__bloco">
        <b className={caixa.aberto ? "resumo-caixa__aberto" : "resumo-caixa__fechado"}>{caixa.aberto ? "Aberto" : "Fechado"}</b>
        <span>{caixa.aberto ? quando : "Abra o caixa na Frente de Caixa"}</span>
      </div>
      <div className="resumo-caixa__bloco">
        <b>{formatarReais(caixa.dinheiro)}</b>
        <span>em dinheiro na gaveta</span>
      </div>
    </div>
  );
}
