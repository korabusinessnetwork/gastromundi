import { mesclarPermissoes } from "@/constants/roles";

/**
 * O cadastro relido de quem está logado quando a matriz "Permissões por cargo"
 * do estabelecimento não pôde ser lida junto (ajuste 1 da revisão da rodada
 * 297). A releitura roda em toda renovação do token e em toda gravação recusada,
 * e o momento mais provável é a internet que acabou de voltar, ainda instável.
 * As permissões montadas pelo padrão do cargo (roles.js) não valem como se
 * fossem a matriz: tiravam do caixa a tela que a matriz liberou, no meio do
 * pedido, e devolviam a que ela tirou.
 *
 * - Com a matriz já carregada pelo app, a base é a linha do cargo nela, e o
 *   ajuste por pessoa relido vai por cima. Vale para o mesmo cargo e para o
 *   cargo que mudou.
 * - Sem matriz carregada e com o mesmo cargo, as permissões da tela ficam como
 *   estão (e o ajuste por pessoa com elas); o resto do cadastro é aplicado.
 * - Sem matriz carregada e com o cargo mudado, vale o padrão do cargo novo, o
 *   lado conservador: o cargo antigo pode ser o de administrador.
 *
 * @param {{
 *   relido: { role: string, permissoesOverride: Record<string, boolean>|null, permissions: Record<string, boolean> },
 *   naTela: { role: string, permissoesOverride: Record<string, boolean>|null, permissions: Record<string, boolean> }|null,
 *   matrizCarregada: Record<string, Record<string, boolean>>|null|undefined,
 * }} args
 */
export function cadastroRelidoSemMatriz({ relido, naTela, matrizCarregada }) {
  const base = matrizCarregada?.[relido.role];
  if (base) return { ...relido, permissions: mesclarPermissoes(base, relido.permissoesOverride, relido.role) };
  if (naTela && naTela.role === relido.role) {
    return { ...relido, permissoesOverride: naTela.permissoesOverride, permissions: naTela.permissions };
  }
  return relido;
}
