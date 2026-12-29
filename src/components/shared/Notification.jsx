import { LuCircleAlert, LuCircleCheck } from "react-icons/lu";
import { useEffect, useRef, useState } from "react";
import "./Notification.css";

const TEMPO_DO_AVISO = 2500;

/**
 * Hook para disparar notificações.
 *
 * `notify(msg, tipo)` mostra um aviso que some sozinho. Com `{ fixo: true }`,
 * o aviso fica na tela até a pessoa tocar em "Entendi": é para falha que mexe
 * com dinheiro ou com a cozinha (fiado que não entrou na conta, pedido que não
 * saiu na produção), que não pode sumir antes de alguém ler (decisão do dono,
 * 2026-12-17). Os fixos ficam numa lista própria: um aviso comum não os tira
 * da tela, e dois fixos seguidos ficam os dois.
 *
 * `chave` é o assunto do aviso, quando o fixo pode deixar de ser verdade (o pedido que
 * não deu para confirmar, e depois se soube). O aviso novo com a mesma chave, fixo ou
 * comum, tira o anterior: senão a tela ficaria dizendo as duas coisas. Sem texto, só tira.
 */
export function useNotification() {
  const [notif, setNotif] = useState(null);
  const [fixos, setFixos] = useState([]);
  const relogio = useRef(null);
  const proximoId = useRef(0);

  const montado = useRef(true);

  // A tela que sai leva o relógio junto: senão ele apaga o aviso de uma tela
  // que não existe mais (e, nos testes, dispara depois do fim do ambiente). O
  // aviso pedido depois da saída (uma gravação que termina tarde) não cria
  // relógio novo. O `true` na montagem cobre o efeito rodado duas vezes no
  // modo estrito do React.
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
      clearTimeout(relogio.current);
    };
  }, []);

  const notify = (msg, type = "ok", { fixo = false, chave = null } = {}) => {
    if (chave) setFixos((lista) => lista.filter((f) => f.chave !== chave));
    if (!msg) return;
    if (fixo) {
      const id = ++proximoId.current;
      setFixos((lista) => [...lista, { id, msg, type, chave }]);
      return;
    }
    if (!montado.current) return;
    // Um relógio por vez: o do aviso anterior não pode apagar este antes da hora.
    clearTimeout(relogio.current);
    setNotif({ msg, type });
    relogio.current = setTimeout(() => setNotif(null), TEMPO_DO_AVISO);
  };

  const dispensar = (id) => setFixos((lista) => lista.filter((f) => f.id !== id));

  return { notif, notify, fixos, dispensar };
}

function Icone({ type }) {
  return type === "err"
    ? <LuCircleAlert size={16} className="notification__icone" aria-hidden="true" />
    : <LuCircleCheck size={16} className="notification__icone" aria-hidden="true" />;
}

/** Aviso que some sozinho, e por baixo os avisos fixos, cada um com "Entendi". */
export default function Notification({ notif, fixos = [], onDispensar }) {
  return (
    <>
      {notif && (
        <div className={`notification notification--${notif.type === "err" ? "erro" : "ok"}`} role="status">
          <Icone type={notif.type} />{" "}{notif.msg}
        </div>
      )}
      {fixos.length > 0 && (
        <div className="notification-fixos">
          {fixos.map((f) => (
            <div key={f.id} className={`notification-fixo notification--${f.type === "err" ? "erro" : "ok"}`} role="alert">
              <span className="notification-fixo__texto"><Icone type={f.type} />{" "}{f.msg}</span>
              <button type="button" className="notification-fixo__btn" onClick={() => onDispensar?.(f.id)}>
                Entendi
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
