import { useEffect, useRef, useState } from "react";
import { useSessao, useComandas } from "@/context/AppContext";
import { HEARTBEAT_MS, travadaPorOutro } from "@/features/comandas/regras/comandaLock";

/**
 * Trava de edição de comanda (Leva 14).
 *
 * Enquanto `ativo` e apontando pra uma comanda real, tenta adquirir a
 * trava dela; segurando, renova a cada HEARTBEAT_MS e libera ao sair.
 * Se outra pessoa chegou primeiro, devolve `bloqueio = { nome, desde }`
 * pra tela mostrar "Em uso por {nome}" — e fica de olho no realtime:
 * quando a trava do outro some/expira, tenta de novo sozinho.
 *
 * A comanda que não está no banco não é comanda em uso (rodada 348, ajuste 3): `sumiu`,
 * sem bloqueio. Ela pode ter fechado em outro aparelho, ou ter sido aberta aqui sem
 * internet e não ter subido: quem confere é a tela.
 *
 * Fail-open por construção: sem migration ou sem rede, adquirirTrava
 * devolve ok:true e o hook vira um no-op.
 */
export function useTravaComanda(order, ativo) {
  const { currentUser } = useSessao();
  const { adquirirTrava, liberarTrava, renovarTrava, pending } = useComandas();
  const [bloqueio, setBloqueio] = useState(null);
  const [sumiu, setSumiu] = useState(false);
  // Bump re-roda a aquisição (usado quando a trava do outro é liberada).
  const [tentativa, setTentativa] = useState(0);
  const seguraRef = useRef(false);

  const id = ativo && order?.id && !order._virtual ? order.id : null;

  // As funções do contexto mudam de identidade a cada render do provider —
  // mantê-las fora das deps evita re-adquirir em loop; refs dão acesso à
  // versão mais recente.
  const fnsRef = useRef({ adquirirTrava, liberarTrava, renovarTrava });
  fnsRef.current = { adquirirTrava, liberarTrava, renovarTrava };

  useEffect(() => {
    setSumiu(false);
    if (!id) { setBloqueio(null); return; }
    let cancelado = false;
    let timer = null;

    (async () => {
      const res = await fnsRef.current.adquirirTrava(id);
      if (cancelado) {
        // A tela já fechou enquanto a aquisição viajava — devolve na hora.
        if (res.ok && !res.semTrava) fnsRef.current.liberarTrava(id);
        return;
      }
      if (res.ok) {
        seguraRef.current = true;
        setBloqueio(null);
        if (!res.semTrava) {
          timer = setInterval(() => { fnsRef.current.renovarTrava(id); }, HEARTBEAT_MS);
        }
      } else {
        seguraRef.current = false;
        setSumiu(Boolean(res.sumiu));
        setBloqueio(res.sumiu ? null : { nome: res.nome, desde: res.desde });
      }
    })();

    return () => {
      cancelado = true;
      if (timer) clearInterval(timer);
      if (seguraRef.current) {
        seguraRef.current = false;
        fnsRef.current.liberarTrava(id);
      }
    };
  }, [id, tentativa]);

  // Bloqueado? Observa o estado local (alimentado pelo realtime): quando a
  // trava do outro é liberada, re-roda a aquisição acima — sem o usuário
  // precisar fechar e reabrir a comanda. O intervalo cobre o caso da trava
  // expirar por TTL (aparelho do outro morreu — não gera evento realtime).
  // Na hora, só quando esta tela viu a trava ativa e depois livre: com a lista atrasada,
  // que nunca a viu, a resposta "em uso" pedia a trava de novo sem parar (ajuste 3).
  const atual = id ? pending.find(o => o.id === id) : null;
  const travada = travadaPorOutro(atual, currentUser?.username);
  const viuTravada = useRef(false);
  useEffect(() => { viuTravada.current = false; }, [id]);
  const semConseguir = Boolean(bloqueio) || sumiu;
  useEffect(() => {
    if (travada) { viuTravada.current = true; return; }
    if (!viuTravada.current || !bloqueio) return;
    viuTravada.current = false;
    setTentativa(t => t + 1);
  }, [travada, bloqueio]);
  useEffect(() => {
    if (!semConseguir) return undefined;
    const timer = setInterval(() => setTentativa(t => t + 1), HEARTBEAT_MS);
    return () => clearInterval(timer);
  }, [semConseguir]);

  return { bloqueio, sumiu };
}
