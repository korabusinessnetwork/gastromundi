import { LuPencil, LuLayers } from "react-icons/lu";
import { formatarReais } from "@/features/delivery/deliveryAdmin";
import { srcDaFoto } from "@/features/delivery/regras/fotoDoDelivery";

// O que a chave diz ao passar o mouse. Travada (quem não é da gerência, que o
// banco recusa), ela diz de quem é a decisão, sem convidar a clicar (rodada
// 298, reteste do QA).
function tituloDaChave({ noSite, ligado, foraDoSite, podeMudar }) {
  if (noSite) return podeMudar ? "Está no cardápio online. Clique para tirar do ar só do site." : "Está no cardápio online. Só a gerência tira do site.";
  if (ligado) {
    const fim = podeMudar ? "Clique para tirar do ar só do site." : "Só a gerência muda esta chave.";
    return `Ligado, mas fora do cardápio online. ${foraDoSite ?? ""} ${fim}`.replace(/\s+/g, " ");
  }
  return podeMudar ? "Fora do cardápio online. Clique para voltar a oferecer." : "Fora do cardápio online. Só a gerência volta a oferecer.";
}

// Card do combo no painel do delivery. Mesmo desenho do card de produto
// (CardProduto): a chave do site ao lado do nome, porque tirar do ar é a
// ação mais frequente, e o editar embaixo. Não tem "remover": o combo é do
// Cadastro Produtos, aba Combos, e tirar do site é a chave.
//
// A chave é a do site; estar no site depende também da composição (rodada
// 291, g9): com a chave ligada e o combo fora da vitrine, o card diz por quê.
// Sem a situação calculada (card montado sozinho), vale a chave e o preço.
export default function CardComboDelivery({ combo, situacao, isAdmin, salvando, onToggle, onEditar }) {
  const semPreco = !(Number(combo.preco_total) > 0);
  const chave = !!combo.disponivel_delivery;
  const { noSite, aviso: foraDoSite } = situacao
    ?? { noSite: chave && !semPreco, aviso: chave && semPreco ? "Sem preço no cadastro, não aparece no site." : null };
  const foto = srcDaFoto(combo.foto_url);

  return (
    <div className="delivery-view__card">
      <div className="delivery-view__card-topo">
        {foto ? (
          <img className="delivery-view__card-foto" src={foto} alt={combo.nome} />
        ) : (
          <div className="delivery-view__card-emoji"><LuLayers aria-hidden="true" /></div>
        )}
        <div className="delivery-view__card-corpo">
          <div className="delivery-view__card-nome-linha">
            <div className="delivery-view__card-nome">{combo.nome}</div>
            <button
              onClick={onToggle}
              disabled={!isAdmin || salvando}
              role="switch"
              aria-checked={chave}
              aria-label={`Oferecer ${combo.nome} no cardápio online`}
              title={tituloDaChave({ noSite, ligado: chave, foraDoSite, podeMudar: isAdmin })}
              className={`delivery-view__disp delivery-view__disp--compacto delivery-view__disp--${chave ? "on" : "off"}`}
            >
              <span className="delivery-view__disp-trilho" aria-hidden="true">
                <span className="delivery-view__disp-bola" />
              </span>
            </button>
          </div>
          {combo.descricao ? (
            <div className="delivery-view__card-desc">{combo.descricao}</div>
          ) : (
            <div className="delivery-view__card-desc delivery-view__card-desc--vazia">
              Sem descrição, o site mostra o que vem no combo.
            </div>
          )}
          {foraDoSite ? (
            <div className="delivery-view__hint delivery-view__hint--fora-do-site" role="note">{foraDoSite}</div>
          ) : semPreco && (
            <div className="delivery-view__hint">Sem preço no cadastro, não aparece no site.</div>
          )}
        </div>
      </div>

      <div className="delivery-view__card-divisor" />

      <div className="delivery-view__card-preco-linha">
        <span className="delivery-view__card-preco">{formatarReais(combo.preco_total ?? 0)}</span>
      </div>

      {isAdmin && (
        <div className="delivery-view__card-acoes">
          <button
            onClick={onEditar}
            className="delivery-view__card-editar"
            aria-label={`Editar ${combo.nome}`}
          >
            <LuPencil size={15} /> Editar
          </button>
        </div>
      )}
    </div>
  );
}
