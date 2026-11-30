import { useState } from "react";

// Estado do gerenciamento de categorias personalizadas.
export function useEstadoCategorias() {
  // ── Categorias ────────────────────────────────────────────────
  const [showCatModal,    setShowCatModal]    = useState(false);
  const [catExtra,        setCatExtra]        = useState([]);
  const [catEditando,     setCatEditando]     = useState(null);
  const [catNova,         setCatNova]         = useState("");
  // Tipo da categoria nova no Radar (id do grupo ou "outro"); vazio até escolher.
  const [catNovaTipo,     setCatNovaTipo]     = useState("");
  const [catOpLoading,    setCatOpLoading]    = useState(false);
  const [catConfirmDelete, setCatConfirmDelete] = useState(null); // nome da categoria a excluir
  const [catErro,         setCatErro]         = useState("");
  const [catExtraCarregado, setCatExtraCarregado] = useState(false);

  return {
    showCatModal,
    setShowCatModal,
    catExtra,
    setCatExtra,
    catEditando,
    setCatEditando,
    catNova,
    setCatNova,
    catNovaTipo,
    setCatNovaTipo,
    catOpLoading,
    setCatOpLoading,
    catConfirmDelete,
    setCatConfirmDelete,
    catErro,
    setCatErro,
    catExtraCarregado,
    setCatExtraCarregado,
  };
}
