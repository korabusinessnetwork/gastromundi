import {
  LuClipboardList, LuReceipt, LuLandmark, LuBike
} from "react-icons/lu";
import Th from "./Th";
import Td from "./Td";
import Empty from "./Empty";
import ChipBtn from "./ChipBtn";
import ExportBar from "./ExportBar";
import { tipoLog, fmtData } from "./apoio";
import { NAO_CONFIRMADO, rotuloDoCargo } from "../regras/autorDoRegistro";
import "./AbaLogs.css";

// Aba Logs: o registro de ações dos operadores.
// Rodada 332 (TD095): o Operador e o Cargo vêm de `l.autor` (regras/autorDoRegistro).
// Só a linha que o banco conferiu na hora sai confirmada; o resto (a linha antiga, mesmo
// com o nome do cadastro pelo login, e a de quem não tem cadastro) aparece apagado e com
// "não confirmado", e a frase acima da tabela diz o que isso quer dizer.
export default function AbaLogs({ tela }) {
  const {
    logTipo, setLogTipo, loadingLogs, erroLogs, recarregarLogs, sz, logsFiltrados, exportLogs,
  } = tela;
  const temNaoConfirmado = logsFiltrados.some((l) => l.autor && !l.autor.conferido);
  return (
          <div className="rel-aba">
            <div className="rel-barra rel-barra--topo rel-barra--filtros">
              {[
                { id: "todos", label: "Todos" },
                { id: "venda", label: "Vendas", Icon: LuReceipt },
                { id: "caixa", label: "Caixa", Icon: LuLandmark },
                // O filtro pega toda ação que começa com "delivery:" (a troca
                // de etapa do pedido e a configuração), rodada 298.
                { id: "delivery", label: "Delivery", Icon: LuBike },
                { id: "auth",  label: "Auth" },
              ].map(({ id, label, Icon }) => (
                <ChipBtn key={id} active={logTipo === id} onClick={() => setLogTipo(id)} sz={sz}>
                  {Icon && <Icon size={13} className="relatorio-view__chip-icone" />}{label}
                </ChipBtn>
              ))}
              <div className="relatorio-view__log-acoes">
                <button
                  onClick={recarregarLogs}
                  className="relatorio-view__log-refresh"
                >
                  {loadingLogs ? "Carregando…" : "↻ Atualizar"}
                </button>
                <ExportBar onPDF={() => exportLogs("pdf")} onXLSX={() => exportLogs("xlsx")} sz={sz} />
              </div>
            </div>

            <div className="rel-conteudo">
              {loadingLogs ? (
                <div className="rel-carregando">Carregando logs…</div>
              ) : erroLogs ? (
                <div className="relatorio-view__empty" role="alert">
                  <div className="relatorio-view__empty-msg">Não deu para carregar o histórico de ações.</div>
                  <button type="button" onClick={recarregarLogs} className="relatorio-view__log-refresh">Tentar de novo</button>
                </div>
              ) : logsFiltrados.length === 0 ? (
                <Empty icon={LuClipboardList} msg="Nenhum evento no período selecionado" sz={sz} />
              ) : (
                <div className="rel-rolagem">
                {temNaoConfirmado && (
                  <p className="aba-logs__nota">
                    Onde está “{NAO_CONFIRMADO}”, o sistema não conferiu na hora quem fez a ação: é um registro antigo, ou de alguém fora do cadastro da equipe. O nome e o cargo podem não ser de quem fez.
                  </p>
                )}
                <table className="rel-tabela rel-tabela--520">
                  <thead>
                    <tr className="rel-linha">
                      <Th>Data / Hora</Th>
                      <Th>Ação</Th>
                      <Th>Operador</Th>
                      <Th>Cargo</Th>
                      <Th>Descrição</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {logsFiltrados.map((l, i) => {
                      const tipo = tipoLog(l.action_type);
                      const autor = l.autor ?? { nome: l.operator_id ?? null, cargo: null, conferido: false };
                      const cargo = rotuloDoCargo(autor.cargo);
                      return (
                        <tr
                          key={l.id ?? i}
                          className="rel-linha rel-linha--destaque"
                        >
                          <Td sz={sz} muted nowrap>{fmtData(l.created_at)}</Td>
                          <Td sz={sz}>
                            <span className="relatorio-view__log-tipo" style={{ "--log-cor": tipo.color }}>
                              {tipo.label}
                            </span>
                          </Td>
                          <Td sz={sz} muted={!autor.conferido}>
                            {autor.nome ?? "—"}
                            {!autor.conferido && (
                              <span className="aba-logs__nao-confirmado">{NAO_CONFIRMADO}</span>
                            )}
                          </Td>
                          <Td sz={sz}>
                            {cargo && autor.conferido ? (
                              <span className="relatorio-view__log-role">{cargo}</span>
                            ) : cargo ? (
                              <span className="rel-apagado">{cargo}</span>
                            ) : <span className="rel-apagado">—</span>}
                          </Td>
                          <Td sz={sz} muted>{l.payload?.msg ?? l.action_type ?? "—"}</Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>
              )}
            </div>
          </div>
  );
}
