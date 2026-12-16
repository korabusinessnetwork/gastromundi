import { LuPencil, LuTrash2 } from "react-icons/lu";

// Cartão de uma mesa no cadastro: arrastável, com editar e remover sempre à
// vista (TD023). Antes os botões só apareciam com o mouse em cima, e na tela
// de toque a ação ficava escondida para quem não sabia que ela existia.
// Editar fica num canto e remover no outro, longe do número no centro.
export default function CardMesaAdmin({ mesa, onEdit, onDelete, onDragStart, onDragEnd }) {
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className="mesas-admin__card"
    >
      <div className="mesas-admin__mesa-numero">{mesa.numero}</div>
      {mesa.capacidade != null && (
        <div className="mesas-admin__mesa-capacidade">{mesa.capacidade}p</div>
      )}

      <button aria-label={`Editar mesa ${mesa.numero}`}
        onClick={e => { e.stopPropagation(); onEdit(); }}
        title="Editar"
        onMouseDown={e => e.stopPropagation()}
        className="mesas-admin__card-botao mesas-admin__card-botao--editar"
      >
        <LuPencil size={13} />
      </button>
      <button aria-label={`Remover mesa ${mesa.numero}`}
        onClick={e => { e.stopPropagation(); onDelete(); }}
        title="Remover"
        onMouseDown={e => e.stopPropagation()}
        className="mesas-admin__card-botao mesas-admin__card-botao--remover"
      >
        <LuTrash2 size={13} />
      </button>
    </div>
  );
}
