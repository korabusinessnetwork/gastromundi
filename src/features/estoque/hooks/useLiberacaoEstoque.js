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

// A liberação mais nova desta aba. A tela que saiu com uma gravação a caminho
// só apaga a liberação no banco quando ela termina, e só se nenhuma tela
// liberou de novo nesse meio tempo: o banco guarda uma liberação por login, e
// apagar ali tiraria a nova (integração da rodada 209).
let liberacaoMaisNova = 0;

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
 * Revisão de segurança da rodada: quem desiste com a senha a caminho do banco
 * (`desistir`, ou sai da tela) não fica com a tela liberada quando a resposta
 * chega, e a liberação que o banco gravou sai de lá; e sair da tela com uma
 * gravação a caminho (`enquantoGrava`) só apaga a liberação quando ela termina.
 *
 * @param {{ aoVencer?: (aviso: string) => void }} [opcoes]
 */
/**
 * O erro não é uma recusa do banco (senha, cargo, mensalidade, muitas
 * tentativas): a rede caiu ou a resposta não veio, e o banco pode ter gravado.
 */
function semRespostaDoBanco(error) {
  const recusa = recusaDoEstoque(error);
  return !recusa || recusa.code === "sem_conexao";
}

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
  // A senha está a caminho do banco, e a pessoa desistiu dela antes da
  // resposta (Cancelar, ou saiu da tela). Ref, e não estado: a resposta chega
  // numa função que já leu o estado de antes.
  const conferindoRef = useRef(false);
  const desistiuRef = useRef(false);
  // Gravações a caminho com a liberação, e a tela que saiu no meio delas.
  const gravandoRef = useRef(0);
  const saiuRef = useRef(false);
  // Qual liberação desta aba é a desta tela (liberacaoMaisNova quando liberou).
  const minhaLiberacaoRef = useRef(0);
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

  const apagarNoBanco = () => {
    noBancoRef.current = false;
    Promise.resolve(bloquearEstoqueNoBanco()).catch(() => {});
  };

  const marcarLiberado = (nome, noBanco) => {
    noBancoRef.current = noBanco;
    if (noBanco) {
      liberacaoMaisNova += 1;
      minhaLiberacaoRef.current = liberacaoMaisNova;
    }
    setLiberado(true);
    setAutorizadoPor(nome);
    setSenha("");
    setSenhaErro("");
    contarPrazo();
  };

  /** Confere a senha digitada. Devolve true quando liberou. */
  const liberar = async () => {
    if (!senha || verificando) return false;
    conferindoRef.current = true;
    desistiuRef.current = false;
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
      conferindoRef.current = false;
      setVerificando(false);
      // Desistiu: a liberação só da tela não acontece, e o banco não tem nada.
      if (desistiuRef.current) return false;
      if (!ok) {
        setSenhaErro(erro || SENHA_RECUSADA_NO_ESTOQUE);
        return false;
      }
      marcarLiberado(null, false);
      return true;
    }

    conferindoRef.current = false;
    setVerificando(false);
    if (desistiuRef.current) {
      // A pessoa desistiu com a resposta a caminho: a tela continua bloqueada,
      // e a liberação que o banco gravou sai de lá, em vez de ficar valendo
      // por até 15 minutos sem tela nenhuma.
      if (error ? semRespostaDoBanco(error) : !recusaDaLiberacao(data)) apagarNoBanco();
      return false;
    }
    if (error) {
      const recusa = recusaDoEstoque(error);
      if (!recusa) reportarFalha(error, { acao: "liberarEstoque", tabela: "estoque_liberacoes" });
      // A resposta pode ter se perdido depois de o banco gravar a liberação
      // (queda no meio): apagar é barato e não deixa uma liberação sem tela.
      if (semRespostaDoBanco(error)) apagarNoBanco();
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

  /**
   * A pessoa desistiu da senha (Cancelar). Com a conferência a caminho do
   * banco, a resposta que chegar não libera a tela; sem conferência a caminho,
   * não há o que desfazer.
   */
  const desistir = () => {
    if (conferindoRef.current) desistiuRef.current = true;
  };

  /** Bloquear: a tela volta a pedir a senha, e a liberação sai do banco. */
  const bloquear = () => {
    const noBanco = noBancoRef.current;
    encerrar(null);
    if (noBanco) apagarNoBanco();
  };

  /**
   * Grava com a liberação. Sair da tela no meio não apaga a liberação no banco
   * antes de a gravação terminar: os ajustes seguintes da contagem cairiam em
   * liberação vencida, e ela ficaria gravada pela metade. Termina a última
   * gravação com a tela já fechada, aí sim a liberação sai do banco.
   */
  const enquantoGrava = async (gravar) => {
    gravandoRef.current += 1;
    try {
      return await gravar();
    } finally {
      gravandoRef.current -= 1;
      if (gravandoRef.current === 0 && saiuRef.current && noBancoRef.current
          && minhaLiberacaoRef.current === liberacaoMaisNova) apagarNoBanco();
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
    if (noBanco) apagarNoBanco();
  };

  // Sair da tela liberada apaga a liberação no banco; com uma gravação a
  // caminho, quando ela terminar (enquantoGrava). Com a senha a caminho, conta
  // como desistir: a resposta que chegar apaga a liberação que o banco gravou.
  useEffect(() => {
    saiuRef.current = false;
    return () => {
      saiuRef.current = true;
      clearTimeout(prazoRef.current);
      prazoRef.current = null;
      if (conferindoRef.current) desistiuRef.current = true;
      if (gravandoRef.current === 0 && noBancoRef.current) apagarNoBanco();
    };
  }, []);

  return {
    liberado, autorizadoPor, senha, setSenha, senhaErro, setSenhaErro, verificando,
    liberar, bloquear, renovar, venceu, desistir, enquantoGrava,
  };
}
