import { LuPackageX, LuCircleX, LuShieldAlert, LuCircleCheck, LuPercent, LuChevronRight } from "react-icons/lu";
import { formatarReais } from "@/lib/dinheiro";
import "./PrecisaAtencao.css";

// O que o dono deveria olhar hoje. Cada aviso vem com ícone e texto, nunca só
// com cor. Sem nada para olhar, diz isso.
export default function PrecisaAtencao({ estoqueBaixo, cancelamentos, diasCertificado, cmv, onAbrirCmv, custoNaoConferido, onConferirCusto, veHistorico = false }) {
  const avisos = [];
  // Sem as fichas técnicas não dá para saber se algum custo passou do limite:
  // "nada pedindo atenção" seria falso (achado na rodada 185).
  if (custoNaoConferido) {
    avisos.push({ id: "cmv-falhou", tom: "alerta", Icone: LuPercent, titulo: "Não deu para conferir o custo dos produtos", texto: "Toque para tentar de novo.", onClick: onConferirCusto });
  }
  if (cmv?.acima?.length > 0) {
    const n = cmv.acima.length;
    avisos.push({ id: "cmv", tom: "alerta", Icone: LuPercent, titulo: `${n} ${n === 1 ? "produto" : "produtos"} com custo acima de ${String(cmv.limite).replace(".", ",")}% do preço`, texto: "Toque para ver a lista com o custo de cada um.", onClick: onAbrirCmv });
  }
  if (estoqueBaixo.length > 0) {
    const nomes = estoqueBaixo.slice(0, 3).join(", ") + (estoqueBaixo.length > 3 ? ` e mais ${estoqueBaixo.length - 3}` : "");
    avisos.push({ id: "estoque", tom: "alerta", Icone: LuPackageX, titulo: `${estoqueBaixo.length} ${estoqueBaixo.length === 1 ? "produto" : "produtos"} com estoque baixo`, texto: nomes });
  }
  // Item cancelado e venda cancelada inteira em avisos separados, cada um
  // apontando para onde aparece: o item, na aba Cancelamentos; a venda inteira,
  // que por regra fica fora daquela aba (RELATORIOS.md), no Histórico de ações,
  // com quem cancelou e quem autorizou (rodada 294, g14).
  const quem = (pessoas) => (pessoas ?? []).slice(0, 3).map((p) => `${p.qtd} por ${p.nome}`).join(", ");
  if (cancelamentos.itens > 0) {
    avisos.push({ id: "cancel", tom: "grave", Icone: LuCircleX, titulo: `Hoje: ${cancelamentos.itens} ${cancelamentos.itens === 1 ? "item cancelado" : "itens cancelados"}, ${formatarReais(cancelamentos.valor)}`, texto: quem(cancelamentos.pessoas) || "Veja os detalhes em Relatório, Cancelamentos." });
  }
  if (cancelamentos.vendasCanceladas > 0) {
    const porQuem = quem(cancelamentos.pessoasVendas);
    avisos.push({
      id: "vendas-canceladas", tom: "grave", Icone: LuCircleX,
      titulo: `Hoje: ${cancelamentos.vendasCanceladas} ${cancelamentos.vendasCanceladas === 1 ? "venda cancelada" : "vendas canceladas"}, ${formatarReais(cancelamentos.valorVendasCanceladas)}`,
      // O Histórico de ações é só da gerência: quem abre o Painel pela
      // permissão de Relatório (um caixa, por exemplo) não é mandado para uma
      // aba que não abre.
      texto: veHistorico
        ? (porQuem ? `${porQuem}. Veja quem autorizou em Relatório, Histórico de ações.` : "Veja quem cancelou e quem autorizou em Relatório, Histórico de ações.")
        : `${porQuem ? `${porQuem}. ` : ""}Para saber quem autorizou, fale com o gerente.`,
    });
  }
  if (diasCertificado != null && diasCertificado <= 30) {
    avisos.push(diasCertificado < 0
      ? { id: "cert", tom: "grave", Icone: LuShieldAlert, titulo: "Certificado digital vencido", texto: "A emissão de nota está parada. Envie o certificado novo na Configuração fiscal." }
      : { id: "cert", tom: "alerta", Icone: LuShieldAlert, titulo: `Certificado digital vence em ${diasCertificado} ${diasCertificado === 1 ? "dia" : "dias"}`, texto: "Renove com a certificadora para não parar a emissão de nota." });
  }
  if (avisos.length === 0) {
    return <p className="precisa-atencao__ok"><LuCircleCheck size={16} aria-hidden="true" /> Nada pedindo atenção agora.</p>;
  }
  return (
    <ul className="precisa-atencao">
      {avisos.map(({ id, tom, Icone, titulo, texto, onClick }) => (
        <li key={id} className={`precisa-atencao__item precisa-atencao__item--${tom}`}>
          {onClick ? (
            <button type="button" className="precisa-atencao__botao" onClick={onClick}>
              <Icone size={16} aria-hidden="true" className="precisa-atencao__icone" />
              <div><b>{titulo}</b><span>{texto}</span></div>
              <LuChevronRight size={16} aria-hidden="true" className="precisa-atencao__seta" />
            </button>
          ) : (
            <>
              <Icone size={16} aria-hidden="true" className="precisa-atencao__icone" />
              <div><b>{titulo}</b><span>{texto}</span></div>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
