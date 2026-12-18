import { useCallback, useEffect, useRef, useState } from "react";
import { liberarEstoqueNoBanco, bloquearEstoqueNoBanco } from "@/features/estoque/dados/saldos";
import { verificarSenhaAdmin } from "@/features/sessao/dados/adminAuth";
import { isRpcAusente } from "@/features/estoque/regras/estoque";
import { reportarFalha } from "@/lib/observabilidade";
import {
  SENHA_RECUSADA_NO_ESTOQUE,
  LIBERACAO_VENCIDA,
  LIBERACAO_VENCIDA_SEM_GRAVAR,
  LIBERACAO_INDISPONIVEL,
  PRAZO_DA_LIBERACAO_MS,
  recusaDoEstoque,
  recusaDaLiberacao,
} from "@/features/estoque/regras/liberacaoEstoque";

/**
 * A liberação do estoque com a senha de um gerente ou admin (TD036, terceira
 * parte, rodada 209), usada pela tela do computador e pela contagem do
 * celular.
 *
 * A senha é conferida no banco (liberar_estoque), que guarda quem liberou e
 * até quando; entrada e ajuste só gravam com a liberação no prazo. Ela vale
 * até Bloquear, sair da tela, ou ficar 15 minutos sem gravar: cada gravação
 * renova o prazo (`renovar`), e o prazo vencido volta a tela para bloqueada
 * com aviso (`aoVencer`). A senha não fica guardada depois de liberar.
 *
 * Banco ainda sem a função (app publicado antes da migration 20270211): a
 * conferência de antes, só na tela, pela verificar_senha_admin.
 *
 * @param {{ aoVencer?: (aviso: string) => void }} [opcoes]
 */
export function useLiberacaoEstoque({ aoVencer } = {}) {
  const [liberado,      setLiberado]      = useState(false);
  const [autorizadoPor, setAutorizadoPor] = useState(null);
  const [senha,         setSenha]         = useState("");
  // Texto: "senha errada" e "não deu para conferir agora" são coisas diferentes.
  const [senhaErro,     setSenhaErro]     = useState("");
  const [verificando,   setVerificando]   = useState(false);

  const prazoRef = useRef(null);
  // A liberação existe no banco (e não só na tela, no caminho de antes).
  const noBancoRef = useRef(false);
  const aoVencerRef = useRef(aoVencer);
  aoVencerRef.current = aoVencer;

  const encerrar = useCallback((aviso) => {
    clearTimeout(prazoRef.current);
    prazoRef.current = null;
    noBancoRef.current = false;
    setLiberado(false);
    setAutorizadoPor(null);
    if (aviso) aoVencerRef.current?.(aviso);
  }, []);

  const contarPrazo = useCallback(() => {
    clearTimeout(prazoRef.current);
    prazoRef.current = setTimeout(() => encerrar(LIBERACAO_VENCIDA_SEM_GRAVAR), PRAZO_DA_LIBERACAO_MS);
  }, [encerrar]);

  const marcarLiberado = (nome, noBanco) => {
    noBancoRef.current = noBanco;
    setLiberado(true);
    setAutorizadoPor(nome);
    setSenha("");
    setSenhaErro("");
    contarPrazo();
  };

  /** Confere a senha digitada. Devolve true quando liberou. */
  const liberar = async () => {
    if (!senha || verificando) return false;
    setVerificando(true);
    setSenhaErro("");
    let data = null, error = null;
    try {
      ({ data, error } = await liberarEstoqueNoBanco(senha));
    } catch (err) {
      error = { message: err?.message ?? String(err) };
    }

    if (error && isRpcAusente(error)) {
      const { ok, erro } = await verificarSenhaAdmin(senha);
      setVerificando(false);
      if (!ok) {
        setSenhaErro(erro || SENHA_RECUSADA_NO_ESTOQUE);
        return false;
      }
      marcarLiberado(null, false);
      return true;
    }

    setVerificando(false);
    if (error) {
      const recusa = recusaDoEstoque(error);
      if (!recusa) reportarFalha(error, { acao: "liberarEstoque", tabela: "estoque_liberacoes" });
      setSenhaErro(recusa?.message ?? LIBERACAO_INDISPONIVEL);
      return false;
    }
    const recusa = recusaDaLiberacao(data);
    if (recusa) {
      setSenhaErro(recusa.message);
      return false;
    }
    marcarLiberado(data.autorizado_por ?? null, true);
    return true;
  };

  /** Bloquear: a tela volta a pedir a senha, e a liberação sai do banco. */
  const bloquear = () => {
    const noBanco = noBancoRef.current;
    encerrar(null);
    if (noBanco) {
      Promise.resolve(bloquearEstoqueNoBanco()).catch(() => {});
    }
  };

  /** Gravou: o prazo de 15 minutos recomeça, como no banco. */
  const renovar = () => {
    if (prazoRef.current) contarPrazo();
  };

  /**
   * O banco recusou a liberação (GME01): venceu, ou quem liberou foi desligado
   * ou perdeu a permissão Estoque com ela ainda no prazo. A recusa desfaz a
   * chamada no banco, então a tela apaga a liberação de lá, como no Bloquear.
   */
  const venceu = () => {
    const noBanco = noBancoRef.current;
    encerrar(LIBERACAO_VENCIDA);
    if (noBanco) {
      Promise.resolve(bloquearEstoqueNoBanco()).catch(() => {});
    }
  };

  // Sair da tela liberada apaga a liberação no banco.
  useEffect(() => () => {
    clearTimeout(prazoRef.current);
    if (noBancoRef.current) {
      Promise.resolve(bloquearEstoqueNoBanco()).catch(() => {});
    }
  }, []);

  return {
    liberado, autorizadoPor, senha, setSenha, senhaErro, setSenhaErro, verificando,
    liberar, bloquear, renovar, venceu,
  };
}
