import { useSessao, useConfig } from "@/context/AppContext";
import { useChavePix } from "@/features/caixa/hooks/useChavePix";
import { montarCodigoPix } from "@/features/caixa/regras/codigoPix";
import { pixNaMaquininha } from "@/features/pdv/regras/pixNaMaquininha";

/**
 * O Pix com QR Code na cobrança, para o caixa do computador e a venda rápida do
 * celular (rodada 230).
 *
 * Sem chave cadastrada, com a leitura falha ou com o Pix passando pela
 * maquininha, `codigoDe` devolve null e a tela cobra como sempre cobrou. O
 * convite para cadastrar é só do administrador, e só quando o banco confirmou
 * que não há chave: numa falha de leitura pode já haver uma.
 *
 * `carregando` e `daCopia` são só para avisar na tela (o QR Code ainda vem, ou a
 * chave é a guardada no aparelho): nenhum dos dois trava a cobrança. `carregando`
 * só liga quando o aparelho tem uma chave guardada: quem nunca teve chave não
 * espera QR Code nenhum.
 *
 * @param {{ ativo?: boolean }} [p] desligado fora da tela de cobrança
 * @returns {{ codigoDe: (valor: number) => string|null, nome: string|null, carregando: boolean, daCopia: boolean, convidar: boolean }}
 */
export function useCobrancaPix({ ativo = true } = {}) {
  const { currentUser, addonHabilitado } = useSessao();
  const { metodosTef } = useConfig();
  const naMaquininha = pixNaMaquininha({ tefLigado: addonHabilitado?.("tef"), metodosTef });
  const comQr = ativo && !naMaquininha;
  const { estado, chave, origem, guardada } = useChavePix({ ativo: comQr });
  return {
    codigoDe: (valor) => (chave ? montarCodigoPix({ ...chave, valor }) : null),
    nome: chave?.nome ?? null,
    carregando: comQr && estado === "carregando" && guardada === true,
    daCopia: origem === "copia",
    convidar: estado === "sem_chave" && currentUser?.role === "admin",
  };
}
