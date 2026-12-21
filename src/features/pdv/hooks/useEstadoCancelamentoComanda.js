import { useState } from "react";

// Estado do cancelamento de comanda inteira, com motivo e senha de gerente.
// TD036: a senha é conferida no banco no mesmo passo do cancelamento, então
// não há mais "senha já autorizada" guardada na tela; `cancelarErro` é a
// recusa que não é da senha (sem internet, mensalidade, falha), mostrada na
// própria janela.
export function useEstadoCancelamentoComanda() {
  const [showCancelarComanda,    setShowCancelarComanda]    = useState(false);
  const [cancelarSenha,          setCancelarSenha]          = useState("");
  const [cancelarSenhaErro,      setCancelarSenhaErro]      = useState("");
  const [cancelarSenhaVis,       setCancelarSenhaVis]       = useState(false);
  const [cancelarErro,           setCancelarErro]           = useState("");
  const [cancelarMotivo,         setCancelarMotivo]         = useState("");
  const [cancelandoComanda,      setCancelandoComanda]      = useState(false);

  return {
    showCancelarComanda, setShowCancelarComanda, cancelarSenha, setCancelarSenha,
    cancelarSenhaErro, setCancelarSenhaErro, cancelarSenhaVis, setCancelarSenhaVis,
    cancelarErro, setCancelarErro, cancelarMotivo, setCancelarMotivo,
    cancelandoComanda, setCancelandoComanda,
  };
}
