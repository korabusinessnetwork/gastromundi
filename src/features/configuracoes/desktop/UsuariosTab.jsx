import { useState } from "react";
import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { useSessao } from "@/context/AppContext";
import { sanitizeInput } from "@/utils";
import { criarAuthUsuario, atualizarSenhaAuth, deletarAuthUsuario } from "@/features/sessao/dados/adminAuth";
import { senhaCurta, MENSAGEM_SENHA_CURTA } from "@/features/sessao/regras/senha";
import {
  loginNoFormato, MENSAGEM_FORMATO_DO_LOGIN, AJUDA_FORMATO_DO_LOGIN, loginReservado, MENSAGEM_LOGIN_RESERVADO,
} from "@/features/sessao/regras/loginDoFuncionario";
import { recusadaPorPermissao } from "@/features/sessao/regras/recusaDePermissao";
import { mudancaDoProprioCargo } from "@/features/configuracoes/regras/proprioCargo";
import { getPermissions, PERMISSION_KEYS, PERMISSION_LABELS, PERMISSION_DESCRICOES, mesclarPermissoes, calcularOverride, permissaoFixaDoCargo, permissaoServeAoCargo, quemPodeTer, ajusteQueVale } from "@/constants/roles";
import { LuEye, LuEyeOff, LuCrown, LuBriefcase, LuMonitor, LuUtensils } from "react-icons/lu";
import PermCheck from "./PermCheck";
import RoleBadge from "./RoleBadge";
import Avatar from "./Avatar";
import Field from "./Field";
import TextInput from "./TextInput";
import StrengthBar from "./StrengthBar";
import ErrBox from "./ErrBox";
import { ROLES, ROLE_MAP, CARGOS_MATRIZ, EMPTY_USER_FORM, traduzirErro } from "./apoio";
import "./UsuariosTab.css";

// Rodada 297 (g1 e g16): as duas frases que dizem por que um campo do cadastro
// não muda.
const CONFIGURACOES_FIXA = "O administrador sempre acessa Configurações, porque é por lá que ele cuida da equipe.";
const LOGIN_FIXO = "O login não muda depois de criado. Para outro login, crie outro usuário.";
// Rodadas 318 e 319: a célula sem quadrinho na tabela "Permissões por cargo" diz quem
// pode ter o acesso (CARGOS_QUE_PODEM_TER, em roles.js).
const soDe = (key) => `Só ${quemPodeTer(key)} podem ter este acesso.`;
// Ajuste da revisão da rodada 297: a matriz por cargo que não foi lida não se
// edita. Marcar uma célula grava o cargo inteiro, e a partir do padrão de fábrica
// isso apagaria o que o estabelecimento configurou nas outras células.
const MATRIZ_LENDO = "Lendo as permissões dos cargos deste estabelecimento…";
const MATRIZ_NAO_LIDA = "Não conseguimos ler as permissões dos cargos deste estabelecimento. Para não apagar o que já está salvo, elas ficam travadas até a leitura dar certo. Recarregue a página para tentar de novo.";
// O mesmo vale para o quadro "Acesso deste funcionário" (segunda volta do ajuste da
// revisão da rodada 297): a exceção da pessoa é gravada como a diferença para o
// cargo, e a partir do padrão de fábrica a exceção que coincide com ele sumiria.
const ACESSO_NAO_LIDO = "Não conseguimos ler as permissões dos cargos deste estabelecimento. Para não apagar o que já está salvo, o acesso deste funcionário fica travado até a leitura dar certo. O resto do cadastro pode ser salvo normalmente. Recarregue a página para tentar de novo.";

export default function UsuariosTab({ sz }) {
  const { users, currentUser, addUser, updateUser, removeUser, rolePermissions, salvarPermissoesCargo, conferirMeuCadastro, loading } = useSessao();

  const [modal,    setModal]    = useState(null); // null | "novo" | "editar" | "resetpw"
  const [editId,   setEditId]   = useState(null);
  const [form,     setForm]     = useState(EMPTY_USER_FORM);
  const [salvando, setSalvando] = useState(false);
  const [erro,     setErro]     = useState("");
  const [verSenha, setVerSenha] = useState(false);
  const [deleteId, setDeleteId] = useState(null);
  const [deletando,setDeletando]= useState(false);
  const [deleteErro, setDeleteErro] = useState("");
  const [salvandoCargo, setSalvandoCargo] = useState(null); // `${role}:${key}` em voo
  const [erroCargo, setErroCargo] = useState("");
  const [confirmandoCargo, setConfirmandoCargo] = useState(false); // o próprio cargo, com o cadastro aberto

  const setF = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const abrirNovo = () => {
    setForm(EMPTY_USER_FORM);
    setErro("");
    setVerSenha(false);
    setEditId(null);
    setModal("novo");
  };

  const abrirEditar = (u) => {
    setForm({
      name: u.name, username: u.username, role: u.role,
      password: "", confirmPassword: "",
      permissions: u.permissoesOverride ?? null,
    });
    setErro("");
    setVerSenha(false);
    setEditId(u.id);
    setModal("editar");
  };

  const fechar = () => { setModal(null); setErro(""); };

  // Quem deixa de ser administrador só volta pela mão de outro administrador.
  const proprioCargo = mudancaDoProprioCargo({
    editadoId: modal === "editar" ? editId : null, usuarioId: currentUser?.id, usuarios: users,
  });

  // A função manage-user recusou por permissão: quem está logado pode ter perdido
  // o cargo de administrador em outro aparelho. A sessão relê o cadastro
  // (rodada 297, g21); as gravações em users já fazem isso no SessaoProvider.
  const relerSeRecusou = (status) => {
    if (recusadaPorPermissao({ status })) conferirMeuCadastro();
  };

  const salvar = async ({ cargoConfirmado = false } = {}) => {
    setErro("");
    const name = sanitizeInput(form.name, 40);
    if (!name) { setErro("Informe o nome."); return; }

    // O login é escolhido só no cadastro novo (rodada 297, g15 e g16): ele vira o
    // e-mail da conta de acesso, que não muda depois. Na edição ele nem vai ao
    // banco, e o formato não é conferido de novo: o primeiro administrador nasce
    // com ponto ou hífen pelo Console, e a regra antiga travava todo o cadastro dele.
    const username = modal === "novo" ? sanitizeInput(form.username, 30).toLowerCase() : null;
    if (modal === "novo") {
      if (!username) { setErro("Informe o usuário."); return; }
      if (!loginNoFormato(username)) { setErro(MENSAGEM_FORMATO_DO_LOGIN); return; }
      // Rodada 335 (TD092): o login delivery é dos pedidos do delivery.
      if (loginReservado(username)) { setErro(MENSAGEM_LOGIN_RESERVADO); return; }
      if (users.some(u => u.username === username)) { setErro("Esse nome de usuário já está em uso."); return; }
    }

    if (form.role !== "admin") {
      if (proprioCargo.trava) { setErro(proprioCargo.trava); return; }
      if (proprioCargo.pedeConfirmacao && !cargoConfirmado) { setConfirmandoCargo(true); return; }
    }

    // Base = permissões do cargo; o funcionário grava só o OVERRIDE (diferença
    // do cargo) ou null quando segue o cargo. O app mescla cargo ⊕ override.
    // Só com o que vale no cargo: o administrador que tinha Configurações
    // desligada (rodada 297) e o caixa que tinha ligado o que não serve a ele
    // (rodadas 318 e 319) voltam a seguir o cargo nessa permissão ao ser salvos.
    const permissions = ajusteQueVale(form.role, form.permissions);

    setSalvando(true);
    try {
      if (modal === "novo") {
        // Sanitiza ANTES de validar: quem vai para o Auth é `plainPwd`, então é
        // ele que precisa passar pela força mínima e pela confirmação. Validando
        // a senha crua, `Ab1<<<<` passava como "Forte" e o Auth recebia `Ab1` —
        // o insert em `users` ia, a conta de Auth era recusada por senha curta e
        // sobrava um funcionário que nunca conseguia entrar.
        const plainPwd = sanitizeInput(form.password, 100);
        if (!plainPwd) { setErro("Informe uma senha inicial."); setSalvando(false); return; }
        if (plainPwd !== sanitizeInput(form.confirmPassword, 100)) { setErro("As senhas não coincidem."); setSalvando(false); return; }
        if (senhaCurta(plainPwd)) { setErro(MENSAGEM_SENHA_CURTA); setSalvando(false); return; }

        // Cria na tabela users primeiro
        const { error } = await addUser({
          name, username, role: form.role, permissions, active: true,
        });
        if (error) { setErro(traduzirErro(error)); setSalvando(false); return; }

        // Cria conta no Supabase Auth via Edge Function
        const { error: authErr, status } = await criarAuthUsuario({ username, password: plainPwd, name, role: form.role });
        if (authErr) { relerSeRecusou(status); setErro("Usuário criado, mas falha no Auth: " + authErr); setSalvando(false); return; }
      } else {
        // Sem `username`: o login não muda depois de criado (rodada 297, g16).
        // Mudar só users.username deixava o e-mail da conta de acesso no login
        // antigo, e o login novo, mostrado na lista, não entrava.
        const changes = { name, role: form.role, permissions };
        if (form.password) {
          // Mesma regra do cadastro: valida a senha que realmente vai ao Auth.
          const plainPwd = sanitizeInput(form.password, 100);
          if (plainPwd !== sanitizeInput(form.confirmPassword, 100)) { setErro("As senhas não coincidem."); setSalvando(false); return; }
          if (senhaCurta(plainPwd)) { setErro(MENSAGEM_SENHA_CURTA); setSalvando(false); return; }
          // Atualiza senha no Supabase Auth
          const editUser = users.find(u => u.id === editId);
          if (editUser?.auth_id) {
            const { error: authErr, status } = await atualizarSenhaAuth(editUser.auth_id, plainPwd);
            if (authErr) { relerSeRecusou(status); setErro("Falha ao atualizar senha no Auth: " + authErr); setSalvando(false); return; }
          }
        }
        const { error } = await updateUser(editId, changes);
        if (error) { setErro(traduzirErro(error)); setSalvando(false); return; }
      }
    } catch (e) {
      setErro("Erro inesperado: " + (e?.message ?? "tente novamente."));
      setSalvando(false);
      return;
    }
    setSalvando(false);
    fechar();
  };

  const confirmarDelete = async () => {
    if (!deleteId || deletando) return;
    setDeletando(true);
    setDeleteErro("");
    try {
      const userDel = users.find(u => u.id === deleteId);
      // A RLS só deixa admin remover usuário.
      // Os dois retornos eram jogados fora: o modal fechava, o funcionário
      // continuava na lista e ninguém dizia que nada tinha acontecido.
      // Rodada 1.2 da revisão (X-05): o acesso sai PRIMEIRO, com o cadastro
      // ainda existindo, porque a função do servidor confere o estabelecimento
      // pelo cadastro. Na ordem antiga, o cadastro sumia antes, a função não
      // achava mais nada e sobrava um acesso vivo sem dono.
      if (userDel?.auth_id) {
        const { error: authErr, status } = await deletarAuthUsuario(userDel.auth_id);
        if (authErr) { relerSeRecusou(status); setDeleteErro(`Não foi possível excluir: ${authErr}`); return; }
      }
      const { error } = await removeUser(deleteId);
      if (error) {
        setDeleteErro(userDel?.auth_id
          ? `O acesso de ${userDel.name} ao sistema foi removido, mas o cadastro ficou na lista (${traduzirErro(error)}). Tente excluir de novo.`
          : traduzirErro(error));
        return;
      }
    } catch (e) {
      // Nenhuma das duas chamadas deveria rejeitar. Se rejeitar, o `finally`
      // abaixo fecha o modal — e sem esta mensagem a pessoa não veria nada:
      // nem sucesso, nem erro, com o funcionário talvez já removido.
      setDeleteErro(
        `Não foi possível concluir a exclusão: ${e?.message || "erro inesperado"}. ` +
        "Confira a lista antes de tentar de novo."
      );
    } finally {
      // Solta o botão sempre — com o `finally` no lugar, uma falha no meio não
      // deixa mais o "Excluindo..." travado para sempre.
      setDeletando(false);
      setDeleteId(null);
    }
  };

  // Só o administrador cria, edita e exclui usuário e grava permissões: a função
  // manage-user aceita só PAPEIS_ADMIN, e a RLS de users e de role_permissions
  // exige o administrador ativo no cadastro (20270304). O gerente com a
  // permissão Configurações confere, mas não muda (rodada 280, TD068: a tela
  // mostrava a ele Novo Usuário, Editar e Excluir, que o servidor recusava).
  const isAdminReal = currentUser?.role === "admin";

  // Mapa EFETIVO de um cargo neste estabelecimento (matriz do tenant ⊕ default
  // do roles.js). Base para o editor de cargo e para o override do funcionário.
  const mapaDoCargo = (role) => rolePermissions?.[role] || getPermissions(role);
  // A sessão deixa a matriz vazia enquanto ela não foi lida: a leitura que dá
  // certo traz sempre todos os cargos.
  const matrizLida = Object.keys(rolePermissions ?? {}).length > 0;

  // Base do cargo escolhido no form + acesso efetivo do funcionário (cargo ⊕
  // override). Usados no editor de override dentro do modal. O ajuste mostrado
  // é o que será gravado: só com o que vale no cargo (rodadas 297, 318 e 319).
  const baseCargoForm = mapaDoCargo(form.role);
  const ajusteForm    = ajusteQueVale(form.role, form.permissions);
  const efetivoForm   = mesclarPermissoes(baseCargoForm, ajusteForm, form.role);
  const temAcessoFixo = PERMISSION_KEYS.some((key) => permissaoFixaDoCargo(form.role, key));
  // A permissão que não serve ao cargo não aparece no quadro (rodada 318), e a
  // exceção guardada só nela, ou só numa que não existe mais (Transferir comandas,
  // rodada 319), não faz o quadro dizer que a pessoa difere do cargo.
  const permissoesDoForm = PERMISSION_KEYS.filter((key) => permissaoServeAoCargo(form.role, key));
  const personalizado = permissoesDoForm.some((key) => Object.hasOwn(ajusteForm ?? {}, key));

  // Liga/desliga uma permissão de um CARGO (persiste na matriz do tenant).
  // Admin fica travado (acesso total); só o admin de verdade edita.
  const toggleCargoPerm = async (role, key) => {
    if (!isAdminReal || role === "admin" || !matrizLida || !permissaoServeAoCargo(role, key)) return;
    const atual = mapaDoCargo(role);
    const desejado = { ...atual, [key]: !atual[key] };
    const marca = `${role}:${key}`;
    setSalvandoCargo(marca);
    setErroCargo("");
    const { error } = await salvarPermissoesCargo(role, desejado);
    setSalvandoCargo(null);
    if (error) setErroCargo(traduzirErro(error));
  };

  // Liga/desliga uma permissão do FUNCIONÁRIO no form. Guarda só o override
  // mínimo (diferença do cargo); volta a null quando iguala o cargo.
  // Sem a matriz lida, a base é o padrão de fábrica, e a diferença para ele
  // descartaria a exceção que coincide com o padrão: o quadro fica travado.
  const toggleOverridePerm = (key) => {
    if (!isAdminReal || !matrizLida || permissaoFixaDoCargo(form.role, key) || !permissaoServeAoCargo(form.role, key)) return;
    const desejado = { ...efetivoForm, [key]: !efetivoForm[key] };
    // O desligado que não serve ao cargo não aparece no quadro, e a diferença para o
    // cargo o perderia: o caixa sem Frente de Caixa que virou garçom a ganharia ao
    // voltar a caixa (integração da rodada 319).
    const escondidas = Object.entries(ajusteForm ?? {}).filter(([k]) => !permissaoServeAoCargo(form.role, k));
    const ajuste = { ...Object.fromEntries(escondidas), ...calcularOverride(desejado, baseCargoForm) };
    setF("permissions", Object.keys(ajuste).length > 0 ? ajuste : null);
  };

  return (
    <div className="usuarios-tab" style={{ "--usu-pad": `${sz.pad}px`, "--usu-pad-sm": `${sz.padSm}px`, "--usu-gap": `${sz.gap}px` }}>

      {/* Card de explicação de cargos e permissões */}
      <div className="usuarios-tab__guia">
        <div className="usuarios-tab__guia-titulo">
          Guia de Cargos e Permissões
        </div>

        {/* Cargos */}
        <div>
          <div className="usuarios-tab__cargos-label">
            Cargos
          </div>
          <div className="usuarios-tab__cargos-grid">
            {[
              { role: "admin",   Icon: LuCrown,     desc: "Acesso total ao sistema: vendas, relatórios, usuários, produtos, abertura e fechamento de caixa." },
              { role: "gerente", Icon: LuBriefcase, desc: "Cuida dos produtos, do estoque e do financeiro, vê os relatórios e opera o caixa." },
              { role: "caixa",   Icon: LuMonitor,   desc: "Opera a Frente de Caixa: abre comandas, lança pedidos e processa pagamentos." },
              { role: "garcom",  Icon: LuUtensils,  desc: "Acessa o Palm pelo celular para abrir mesas e lançar pedidos diretamente da mesa." },
            ].map(item => {
              const r = ROLE_MAP[item.role];
              return (
                <div key={item.role} className="usuarios-tab__cargo-card" style={{ "--cargo-cor": r.color }}>
                  <div className="usuarios-tab__cargo-topo">
                    <span className="usuarios-tab__cargo-icone"><item.Icon size={20} /></span>
                    <RoleBadge role={item.role} sz={sz} />
                  </div>
                  <div className="usuarios-tab__cargo-desc">
                    {item.desc}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

      </div>

      {/* Editor: Permissões por cargo (matriz do estabelecimento) */}
      <div className="perm-matriz usuarios-tab__matriz">
        <div className="perm-matriz__head">
          <div className="perm-matriz__titulo">Permissões por cargo</div>
          <div className="perm-matriz__nota">
            {isAdminReal
              ? "Marque o que cada cargo acessa neste estabelecimento. Vale para todos os funcionários do cargo, exceções por pessoa ficam no cadastro do usuário."
              : "Só o administrador altera as permissões dos cargos. Aqui você confere o que cada um acessa."}
            {" Onde não há quadrinho, o acesso não serve ao cargo."}
          </div>
        </div>
        {!matrizLida && (
          <p className="usuarios-tab__matriz-nao-lida" role="status">
            {loading ? MATRIZ_LENDO : MATRIZ_NAO_LIDA}
          </p>
        )}
        <ErrBox msg={erroCargo} />
        <div className="perm-matriz__scroll">
          <table className="perm-matriz__tabela">
            <thead>
              <tr>
                <th className="perm-matriz__th-perm">Permissão</th>
                {CARGOS_MATRIZ.map(r => (
                  <th key={r.id} className="perm-matriz__th-cargo">
                    <span className="perm-matriz__th-cargo-label" style={{ "--cargo-cor": r.color }}>{r.label}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERMISSION_KEYS.map(key => (
                <tr key={key} className="perm-matriz__row">
                  <td className="perm-matriz__perm">
                    <div className="perm-matriz__perm-label">{PERMISSION_LABELS[key]}</div>
                    <div className="perm-matriz__perm-desc">{PERMISSION_DESCRICOES[key]}</div>
                  </td>
                  {CARGOS_MATRIZ.map(r => {
                    if (!permissaoServeAoCargo(r.id, key)) {
                      return (
                        <td key={r.id} className="perm-matriz__cell">
                          <span className="usuarios-tab__nao-serve" role="img" aria-label={soDe(key)} title={soDe(key)}>{"—"}</span>
                        </td>
                      );
                    }
                    const efetivo = mapaDoCargo(r.id);
                    const on = !!efetivo[key];
                    const travado = r.id === "admin"; // admin sempre acesso total
                    const editavel = isAdminReal && !travado && matrizLida;
                    const emVoo = salvandoCargo === `${r.id}:${key}`;
                    return (
                      <td key={r.id} className="perm-matriz__cell">
                        <PermCheck
                          on={on}
                          color={r.color}
                          disabled={!editavel || emVoo}
                          locked={travado}
                          onClick={() => toggleCargoPerm(r.id, key)}
                          titulo={travado ? "O administrador tem acesso total (não editável)" : `${on ? "Remover" : "Dar"} acesso: ${PERMISSION_LABELS[key]}`}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Header */}
      <div className="usuarios-tab__header">
        <div className="usuarios-tab__contagem">
          {users.length} usuário{users.length !== 1 ? "s" : ""} ativo{users.length !== 1 ? "s" : ""}
        </div>
        {isAdminReal ? (
          <button
            onClick={abrirNovo}
            className="usuarios-tab__btn-novo"
          >
            + Novo Usuário
          </button>
        ) : (
          <div className="usuarios-tab__so-admin">Só o administrador cria, edita e exclui usuários.</div>
        )}
      </div>

      {/* Aviso da última exclusão que não deu certo — fica em cima da lista,
          que é onde a pessoa olha para saber se o funcionário saiu ou não. */}
      {deleteErro && (
        <div role="alert">
          <ErrBox msg={deleteErro} />
        </div>
      )}

      {/* Tabela */}
      <div className="usuarios-tab__tabela-moldura">
        <table className="usuarios-tab__tabela">
          <thead>
            <tr className="usuarios-tab__thead-tr">
              {["", "Nome", "Usuário", "Cargo", "Acesso", ""].map((h, i) => (
                // TD015: cabeçalho literal da tabela de usuários, não vem de dado.
                <th key={i} className="usuarios-tab__th">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {users.map(u => (
              <tr
                key={u.id}
                className="usuarios-tab__tr"
              >
                <td className="usuarios-tab__td usuarios-tab__td--avatar">
                  <Avatar name={u.name} size={36} />
                </td>
                <td className="usuarios-tab__td">
                  <div className="usuarios-tab__nome">
                    {u.name}
                    {u.id === currentUser?.id && (
                      <span className="usuarios-tab__voce">você</span>
                    )}
                  </div>
                </td>
                <td className="usuarios-tab__td usuarios-tab__username">
                  @{u.username}
                </td>
                <td className="usuarios-tab__td">
                  <RoleBadge role={u.role} sz={sz} />
                </td>
                <td className="usuarios-tab__td">
                  <div className="usuarios-tab__perm-chips">
                    {u.permissions?.pdv  && <span className="usuarios-tab__perm-chip usuarios-tab__perm-chip--pdv">PDV</span>}
                    {u.permissions?.palm && <span className="usuarios-tab__perm-chip usuarios-tab__perm-chip--palm">Palm</span>}
                  </div>
                </td>
                <td className="usuarios-tab__td usuarios-tab__td--acoes">
                  {isAdminReal && (
                    <div className="usuarios-tab__acoes">
                      <button
                        onClick={() => abrirEditar(u)}
                        className="usuarios-tab__action-btn usuarios-tab__action-btn--editar"
                      >
                        Editar
                      </button>
                      {u.id !== currentUser?.id && (
                        <button
                          onClick={() => { setDeleteErro(""); setDeleteId(u.id); }}
                          className="usuarios-tab__action-btn usuarios-tab__action-btn--excluir"
                        >
                          Excluir
                        </button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Modal Novo / Editar */}
      {modal && (
        <div
          {...fecharAoClicarFora(fechar)}
          className="cfg__overlay"
        >
          <div className="usuarios-tab__modal">
            <div className="usuarios-tab__modal-titulo">
              {modal === "novo" ? "Novo Usuário" : "Editar Usuário"}
            </div>

            <Field label="Nome completo *">
              <TextInput value={form.name} onChange={v => setF("name", v)} placeholder="Ex: João Silva" maxLength={40} sz={sz} autoFocus />
            </Field>

            {/* O navegador reconhecia este par login+senha como a tela de login
                e preenchia sozinho com o usuário logado: quem abria "Novo
                Usuário" via "matheus" já escrito no campo, editável e válido —
                a um clique de sobrescrever a própria conta de admin. Campo de
                cadastro novo nunca pode vir preenchido com uma identidade que
                já existe. */}
            {modal === "novo" ? (
              <Field label="Usuário (login) *">
                <TextInput
                  value={form.username}
                  onChange={v => setF("username", v.toLowerCase())}
                  placeholder="Ex: joao"
                  maxLength={30}
                  sz={sz}
                  name="novo-usuario-login"
                  autoComplete="off"
                  ignorarGerenciadorDeSenha
                />
                <div className="usuarios-tab__ajuda">{AJUDA_FORMATO_DO_LOGIN}</div>
              </Field>
            ) : (
              // Rodada 297 (g16): o login vira o e-mail da conta de acesso, que não
              // muda depois de criado. Só de leitura, com o motivo logo abaixo.
              <Field label="Usuário (login)">
                <input
                  value={form.username}
                  readOnly
                  autoComplete="off"
                  aria-describedby="usuarios-tab-login-fixo"
                  className="cfg__input cfg__input--disabled usuarios-tab__login-fixo"
                />
                <div id="usuarios-tab-login-fixo" className="usuarios-tab__ajuda">{LOGIN_FIXO}</div>
              </Field>
            )}

            <Field label="Cargo *">
              <div className="usuarios-tab__cargo-chips">
                {ROLES.map(r => (
                  <button
                    key={r.id}
                    onClick={() => setF("role", r.id)}
                    disabled={Boolean(proprioCargo.trava) && r.id !== "admin"}
                    aria-describedby={proprioCargo.trava && r.id !== "admin" ? "usuarios-tab-cargo-aviso" : undefined}
                    className={`usuarios-tab__cargo-chip${form.role === r.id ? " usuarios-tab__cargo-chip--ativo" : ""}`}
                    style={{ "--cargo-cor": r.color }}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              {proprioCargo.trava && (
                <p id="usuarios-tab-cargo-aviso" className="usuarios-tab__cargo-aviso">{proprioCargo.trava}</p>
              )}
            </Field>

            {/* Permissões específicas deste funcionário (override sobre o cargo) */}
            <div className="perm-override">
              <div className="perm-override__head">
                <div>
                  <div className="perm-override__titulo">Acesso deste funcionário</div>
                  <div className="perm-override__sub">
                    {personalizado
                      ? "Personalizado, difere do cargo em algumas permissões."
                      : `Segue o cargo ${ROLE_MAP[form.role]?.label ?? form.role}. Ajuste abaixo só se precisar de exceções.`}
                  </div>
                </div>
                {personalizado && isAdminReal && (
                  <button
                    type="button"
                    className="perm-override__reset"
                    disabled={!matrizLida}
                    aria-describedby={matrizLida ? undefined : "usuarios-tab-acesso-nao-lido"}
                    onClick={() => setF("permissions", null)}
                  >
                    Seguir o cargo
                  </button>
                )}
              </div>
              {!matrizLida && (
                <p id="usuarios-tab-acesso-nao-lido" className="usuarios-tab__matriz-nao-lida">
                  {loading ? MATRIZ_LENDO : ACESSO_NAO_LIDO}
                </p>
              )}
              <div className="perm-override__grid">
                {permissoesDoForm.map(key => {
                  const on = !!efetivoForm[key];
                  const custom = !!ajusteForm && Object.prototype.hasOwnProperty.call(ajusteForm, key);
                  const fixa = permissaoFixaDoCargo(form.role, key);
                  const motivos = [fixa && "usuarios-tab-acesso-fixo", !matrizLida && "usuarios-tab-acesso-nao-lido"].filter(Boolean);
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={!isAdminReal || fixa || !matrizLida}
                      aria-describedby={motivos.length > 0 ? motivos.join(" ") : undefined}
                      onClick={() => toggleOverridePerm(key)}
                      title={PERMISSION_DESCRICOES[key]}
                      aria-pressed={on}
                      className={`perm-override__item${on ? " perm-override__item--on" : ""}${custom ? " perm-override__item--custom" : ""}`}
                    >
                      <span className="perm-override__check">{on ? "✓" : "—"}</span>
                      <span className="perm-override__label">{PERMISSION_LABELS[key]}</span>
                    </button>
                  );
                })}
              </div>
              {permissoesDoForm.length < PERMISSION_KEYS.length && (
                <p className="usuarios-tab__acesso-fixo">
                  {`Os outros acessos não servem ao cargo ${ROLE_MAP[form.role]?.label ?? form.role}. Para liberar um deles, mude o cargo da pessoa.`}
                </p>
              )}
              {temAcessoFixo && (
                <p id="usuarios-tab-acesso-fixo" className="usuarios-tab__acesso-fixo">{CONFIGURACOES_FIXA}</p>
              )}
            </div>

            <div className="usuarios-tab__senha-secao">
              <div className="usuarios-tab__senha-titulo">
                {modal === "novo" ? "Senha inicial *" : "Redefinir senha (deixe em branco para manter)"}
              </div>

              <div className="usuarios-tab__senha-campos">
                <Field label="Senha">
                  <div className="usuarios-tab__senha-wrap">
                    <TextInput
                      type={verSenha ? "text" : "password"}
                      value={form.password}
                      onChange={v => setF("password", v)}
                      placeholder="••••••••"
                      sz={sz}
                      name="novo-usuario-senha"
                      autoComplete="new-password"
                      ignorarGerenciadorDeSenha
                    />
                    <button
                      type="button"
                      onClick={() => setVerSenha(v => !v)}
                      className="usuarios-tab__senha-olho"
                    >
                      {verSenha ? <LuEyeOff size={16} /> : <LuEye size={16} />}
                    </button>
                  </div>
                  <StrengthBar pwd={form.password} />
                </Field>
                <Field label="Confirmar Senha">
                  <div className="usuarios-tab__senha-wrap">
                    <TextInput
                      type={verSenha ? "text" : "password"}
                      value={form.confirmPassword}
                      onChange={v => setF("confirmPassword", v)}
                      placeholder="••••••••"
                      sz={sz}
                      name="novo-usuario-senha-confirmacao"
                      autoComplete="new-password"
                      ignorarGerenciadorDeSenha
                    />
                    <button
                      type="button"
                      onClick={() => setVerSenha(v => !v)}
                      className="usuarios-tab__senha-olho"
                    >
                      {verSenha ? <LuEyeOff size={16} /> : <LuEye size={16} />}
                    </button>
                  </div>
                </Field>
              </div>
            </div>

            <ErrBox msg={erro} />

            <div className="usuarios-tab__botoes">
              <button onClick={fechar} className="cfg__cancel-btn">Cancelar</button>
              <button
                onClick={() => salvar()}
                disabled={salvando}
                className="usuarios-tab__btn-salvar"
              >
                {salvando ? "Salvando..." : modal === "novo" ? "Criar Usuário" : "Salvar Alterações"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mudar o próprio cargo: por cima do cadastro, que continua aberto */}
      {confirmandoCargo && (
        <div
          {...fecharAoClicarFora(() => setConfirmandoCargo(false))}
          className="cfg__overlay"
        >
          <div className="usuarios-tab__confirm-modal">
            <div className="usuarios-tab__confirm-titulo">Mudar o seu cargo?</div>
            <div className="usuarios-tab__confirm-ajuda">
              O seu cargo passa de Administrador para {ROLE_MAP[form.role]?.label ?? form.role}. Só outro administrador
              pode devolver.
            </div>
            <div className="usuarios-tab__botoes">
              <button onClick={() => setConfirmandoCargo(false)} className="cfg__cancel-btn">Cancelar</button>
              <button
                onClick={() => { setConfirmandoCargo(false); salvar({ cargoConfirmado: true }); }}
                className="usuarios-tab__btn-salvar"
              >
                Sim, mudar meu cargo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Confirmar Desativação */}
      {deleteId && (
        <div
          {...fecharAoClicarFora(() => setDeleteId(null))}
          className="cfg__overlay"
        >
          <div className="usuarios-tab__confirm-modal">
            {(() => {
              const u = users.find(x => x.id === deleteId);
              return (
                <>
                  <div className="usuarios-tab__confirm-titulo">Excluir usuário?</div>
                  <div className="usuarios-tab__confirm-sub">
                    <strong>{u?.name}</strong> · @{u?.username}
                  </div>
                  <div className="usuarios-tab__confirm-ajuda">
                    O usuário será excluído do sistema. Esta ação não pode ser desfeita.
                  </div>
                  <div className="usuarios-tab__botoes">
                    <button onClick={() => setDeleteId(null)} className="cfg__cancel-btn">Cancelar</button>
                    <button
                      onClick={confirmarDelete}
                      disabled={deletando}
                      className="usuarios-tab__btn-excluir"
                    >
                      {deletando ? "Excluindo..." : "Sim, excluir"}
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
