import { useState } from "react";
import {
  LuPencil, LuTrash2, LuX, LuUtensils } from "react-icons/lu";
import {
  formatarReais
} from "@/features/delivery/deliveryAdmin";

// O que a chave diz ao passar o mouse. Travada (quem não é da gerência, que o
// banco recusa), ela diz de quem é a decisão, sem convidar a clicar (rodada
// 298, reteste do QA).
function tituloDaChave({ noSite, ligado, foraDoSite, podeMudar }) {
  if (noSite) return podeMudar ? "Está no cardápio online. Clique para tirar do ar." : "Está no cardápio online. Só a gerência tira do ar.";
  if (ligado) {
    const fim = podeMudar ? "Clique para tirar do delivery." : "Só a gerência muda esta chave.";
    return `Ligado no delivery, mas fora do cardápio online. ${foraDoSite ?? ""} ${fim}`.replace(/\s+/g, " ");
  }
  return podeMudar ? "Fora do cardápio online. Clique para voltar a oferecer." : "Fora do cardápio online. Só a gerência volta a oferecer.";
}

// Sem a situação calculada (card montado sozinho), vale a chave, como antes.
export default function CardProduto({ item, situacao, isAdmin, ehAddon, onEditar, onRemover, onToggle }) {
  const nome = item.produto?.name || "(produto removido do PDV)";
  const preco = item.produto?.price;
  const [confirmar, setConfirmar] = useState(false);
  // A chave é a do delivery; estar no site depende também do cadastro do PDV
  // e da cozinha (rodada 291, g9). Chave ligada e fora do site: o card diz
  // por quê, em vez de afirmar que está no ar.
  const { noSite, aviso: foraDoSite } = situacao ?? { noSite: !!item.disponivel, aviso: null };

  return (
    <div className="delivery-view__card">
      <div className="delivery-view__card-topo">
        {item.foto_url ? (
          <img className="delivery-view__card-foto" src={item.foto_url} alt={nome} />
        ) : (
          <div className="delivery-view__card-emoji"><LuUtensils aria-hidden="true" /></div>
        )}
        <div className="delivery-view__card-corpo">
          {/* Disponibilidade fica AQUI, ao lado do nome, e não dentro do
              "Editar". Tirar um item do ar é a coisa mais frequente do dia
              (acabou o ingrediente) e precisa ser um clique na grade, não
              abrir modal, achar a chave, salvar e fechar. Dentro do editar
              ela também virava rascunho: só valia depois do "Salvar". */}
          <div className="delivery-view__card-nome-linha">
            <div className="delivery-view__card-nome">{nome}</div>
            <button
              onClick={onToggle}
              disabled={!isAdmin}
              role="switch"
              aria-checked={!!item.disponivel}
              aria-label={`Oferecer ${nome} no cardápio online`}
              title={tituloDaChave({ noSite, ligado: !!item.disponivel, foraDoSite, podeMudar: isAdmin })}
              className={`delivery-view__disp delivery-view__disp--compacto delivery-view__disp--${item.disponivel ? "on" : "off"}`}
            >
              {/* Só o trilho e a bolinha, sem a palavra. Aqui o card tem
                  300px e a chave com texto comia 130 deles: "Hmaburguer de
                  cheedar" virava "Hmabur…", e cardápio em que não se lê o
                  nome do produto não serve. O estado continua dito por
                  extenso no title e no aria-label; na tabela de Produtos,
                  que tem coluna própria, a palavra aparece. */}
              <span className="delivery-view__disp-trilho" aria-hidden="true">
                <span className="delivery-view__disp-bola" />
              </span>
            </button>
          </div>
          {foraDoSite && (
            <div className="delivery-view__hint delivery-view__hint--fora-do-site" role="note">{foraDoSite}</div>
          )}
          {item.descricao ? (
            <div className="delivery-view__card-desc">{item.descricao}</div>
          ) : (
            <div className="delivery-view__card-desc delivery-view__card-desc--vazia">
              {/* Só a gerência tem o Editar: para quem só confere, o convite
                  a clicar seria para um botão que não existe. */}
              {isAdmin ? "Sem descrição, clique em editar para caprichar." : "Sem descrição."}
            </div>
          )}
        </div>
      </div>

      <div className="delivery-view__card-divisor" />

      <div className="delivery-view__card-preco-linha">
        <span className="delivery-view__card-preco">
          {preco != null ? formatarReais(preco) : "—"}
        </span>
      </div>

      {isAdmin && (
        <div className="delivery-view__card-acoes">
          {confirmar ? (
            <>
              <button
                onClick={onRemover}
                className="delivery-view__card-editar delivery-view__card-editar--perigo"
              >
                <LuTrash2 size={15} /> Confirmar remoção
              </button>
              <button aria-label="Cancelar"
                onClick={() => setConfirmar(false)}
                className="delivery-view__card-remover delivery-view__card-remover--neutro"
                title="Cancelar"
              >
                <LuX size={16} />
              </button>
            </>
          ) : (
            <>
              <button
                onClick={onEditar}
                className="delivery-view__card-editar"
              >
                <LuPencil size={15} /> Editar
              </button>
              <button aria-label={ehAddon ? "Tirar do delivery" : "Excluir"}
                onClick={() => setConfirmar(true)}
                className="delivery-view__card-remover"
                title={ehAddon ? "Tirar do delivery" : "Excluir"}
              >
                <LuTrash2 size={16} />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
