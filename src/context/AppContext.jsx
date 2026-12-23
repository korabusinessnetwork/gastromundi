import { Fragment, useRef } from "react";
import { SessaoProvider, useSessaoCarga } from "./SessaoProvider";
import { OfflineProvider } from "./OfflineProvider";
import { ConfigProvider } from "./ConfigProvider";
import { CatalogoProvider } from "./CatalogoProvider";
import { ComandasProvider } from "./ComandasProvider";
import { CaixaProvider } from "./CaixaProvider";
import { CoordenacaoDaCarga } from "@/app/CoordenacaoDaCarga";

/**
 * Tudo o que guarda dado do estabelecimento mora aqui dentro (rodada 235).
 *
 * A chave muda a cada saída (o botão Sair, a inatividade, o teto de 8 horas,
 * o SIGNED_OUT), e o React monta os provedores do zero: quem entra depois nunca
 * encontra o cardápio, as vendas ou o caixa de quem saiu. Vale sozinho para
 * provedor novo, sem ninguém lembrar de zerar campo por campo, e a resposta que
 * chega atrasada para um provedor que já saiu não escreve em lugar nenhum.
 *
 * A chave não muda no login: a tela de login espera a carga montada, com o que
 * foi digitado. E a fila offline não mora no provedor, mora em
 * `@/lib/offline/filaApp`: remontar não perde venda nenhuma.
 */
function DadosDoEstabelecimento({ children }) {
  const { saidas } = useSessaoCarga();
  return <Fragment key={saidas}>{children}</Fragment>;
}

/**
 * A porta do contexto do app (fase 2 do plano de refatoração, ADR-015).
 *
 * Só monta os provedores, cada um dono de um assunto, e a coordenação no
 * centro. As referências abaixo nascem aqui porque são divididas entre a
 * coordenação, que as descobre ou preenche na carga, e os provedores, que as
 * usam. As telas leem pelos ganchos reexportados no fim deste arquivo.
 */
export function AppProvider({ children }) {
  const tenantIdRef = useRef(null);
  // Banco sem a coluna `users.permissions` (migration não aplicada): a carga
  // descobre, as escritas de usuário da sessão obedecem.
  const permsColunaIndisponivelRef = useRef(false);
  // "Recarregar os dados" é a carga da coordenação, lá dentro.
  const recarregarRef = useRef(() => {});
  // Banco sem as colunas da trava de edição (migration não aplicada): a carga
  // descobre, as travas das comandas obedecem.
  const lockIndisponivelRef = useRef(false);
  // A fila offline é do aparelho e atravessa a saída (rodada 235): a passada do
  // reenvio que ficou no meio de um envio ainda conta como passada para o login
  // seguinte, e o contador que ela atualiza é o do provedor que está na tela.
  const drenandoRef = useRef(false);
  const relerFilaRef = useRef(() => {});
  // De fora para dentro, cada um só depende dos que estão por fora dele. A
  // coordenação (carga, dreno da fila, Jarvas) fica no centro. Provedor novo
  // com dado do estabelecimento entra dentro de `DadosDoEstabelecimento`.
  return (
    <SessaoProvider tenantIdRef={tenantIdRef} carregarRef={recarregarRef} permsColunaIndisponivelRef={permsColunaIndisponivelRef}>
      <DadosDoEstabelecimento>
        <OfflineProvider tenantIdRef={tenantIdRef} recarregarRef={recarregarRef} relerFilaRef={relerFilaRef}>
          <ConfigProvider tenantIdRef={tenantIdRef}>
            <CatalogoProvider>
              <ComandasProvider lockIndisponivelRef={lockIndisponivelRef}>
                <CaixaProvider>
                  <CoordenacaoDaCarga
                    tenantIdRef={tenantIdRef}
                    lockIndisponivelRef={lockIndisponivelRef}
                    recarregarRef={recarregarRef}
                    permsColunaIndisponivelRef={permsColunaIndisponivelRef}
                    drenandoRef={drenandoRef}
                  >
                    {children}
                  </CoordenacaoDaCarga>
                </CaixaProvider>
              </ComandasProvider>
            </CatalogoProvider>
          </ConfigProvider>
        </OfflineProvider>
      </DadosDoEstabelecimento>
    </SessaoProvider>
  );
}

// Movido para o CatalogoProvider na tarefa 2.9; reexportado por causa do teste.
export { aplicarNumeroRemoto } from "./CatalogoProvider";

// Os ganchos de cada assunto (fase 2 do plano de refatoração). As telas
// importam daqui, para continuar existindo uma porta só para o contexto e os
// testes continuarem dublando um módulo só.
export { useSessao } from "./SessaoContext";
export { useOffline } from "./OfflineContext";
export { useConfig } from "./ConfigContext";
export { useCatalogo } from "./CatalogoContext";
export { useComandas } from "./ComandasContext";
export { useCaixa } from "./CaixaContext";
