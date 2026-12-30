import { useState } from "react";
import { useOffline } from "@/context/AppContext";
import { autorizarDescontoNoBanco } from "@/features/caixa/dados/vendas";
import { recusaDoDesconto, autorizacaoDaVendaGuardada, vendaJaRegistradaNoBanco } from "@/features/caixa/regras/descontoNoBanco";

/**
 * Rodada 210 (TD036, quarta parte): a autorização de uma venda guardada na
 * fila. O gerente digita a senha; a autorização é gravada no banco com o id e
 * o desconto exato da venda guardada (autorizar_desconto, com o limite de
 * tentativas), e a venda é liberada para subir na próxima passada do reenvio,
 * que `aoLiberar` dispara na hora.
 *
 * Ajuste 2 da revisão: se o banco diz que a venda já foi registrada, ela já
 * está no caixa (entrou e a resposta se perdeu, e o reenvio ficou guardado
 * porque o estabelecimento estava bloqueado pela mensalidade). Ela é liberada
 * do mesmo jeito, sem autorização nenhuma: o reenvio cai no ja_existia, que não
 * grava nada, e a tira da fila e do aviso.
 *
 * @param {{ uid: string, vendaId: string, desconto: number, subtotal: number, valorTaxa: number }} venda
 * @param {{ aoLiberar?: () => void }} [opcoes]
 */
export function useVendaGuardada(venda, { aoLiberar } = {}) {
  const { liberarVendaGuardada, trocarClienteDaVendaGuardada } = useOffline();
  const [senha, setSenhaLocal] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  const podeAutorizar = !!senha.trim() && !enviando;

  const setSenha = (valor) => {
    setSenhaLocal(valor);
    setErro("");
  };

  const autorizar = async () => {
    if (!podeAutorizar) return;
    setEnviando(true);
    setErro("");
    try {
      const resposta = await autorizarDescontoNoBanco(venda.vendaId, { ...autorizacaoDaVendaGuardada(venda), senha });
      const recusa = vendaJaRegistradaNoBanco(resposta) ? null : recusaDoDesconto(resposta);
      if (recusa) {
        setErro(recusa.message);
        return;
      }
      // A senha não fica em memória depois de usada.
      setSenhaLocal("");
      liberarVendaGuardada(venda.uid);
      aoLiberar?.();
    } finally {
      setEnviando(false);
    }
  };

  // Rodada 212 (TD050): a venda recusada por outro motivo volta a subir pelo
  // "Tentar de novo": sai da guarda, com a receita e a nota que esperam por ela,
  // e a passada é pedida na hora. Se o banco recusar de novo, ela volta para a
  // guarda na mesma passada.
  const tentarDeNovo = async () => {
    if (enviando) return;
    setEnviando(true);
    try {
      liberarVendaGuardada(venda.uid);
      await aoLiberar?.();
    } finally {
      setEnviando(false);
    }
  };

  // Rodada 317: a venda do cliente excluído sobe sem ele (`null`) ou, no fiado, com o
  // cliente escolhido. A troca fica na fila antes do envio; se ela não pôde ser feita
  // (o login deste aparelho mudou), nada é enviado e o aviso diz por quê.
  const enviarComOCliente = async (clienteId) => {
    if (enviando) return;
    setEnviando(true);
    setErro("");
    try {
      const { error } = trocarClienteDaVendaGuardada(venda.uid, clienteId);
      if (error) {
        setErro(error);
        return;
      }
      await aoLiberar?.();
    } finally {
      setEnviando(false);
    }
  };

  return { senha, setSenha, erro, enviando, podeAutorizar, autorizar, tentarDeNovo, enviarComOCliente };
}
