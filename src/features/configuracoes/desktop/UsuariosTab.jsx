import { useState } from "react";
import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { useSessao, useConfig } from "@/context/AppContext";
import { sanitizeInput } from "@/utils";
import { criarAuthUsuario, atualizarSenhaAuth, deletarAuthUsuario } from "@/features/sessao/dados/adminAuth";
import { senhaCurta, MENSAGEM_SENHA_CURTA } from "@/features/sessao/regras/senha";
import { mudancaDoProprioCargo } from "@/features/configuracoes/regras/proprioCargo";
import { getPermissions, PERMISSION_KEYS, PERMISSION_LABELS, PERMISSION_DESCRICOES, mesclarPermissoes, calcularOverride, ehGerencia } from "@/constants/roles";
import { LuEye, LuEyeOff, LuCrown, LuBriefcase, LuMonitor, LuUtensils } from "react-icons/lu";
import PermCheck from "./PermCheck";
import RoleBadge from "./RoleBadge";
import Avatar from "./Avatar";
import Field from "./Field";
import TextInput from "./TextInput";
import StrengthBar from "./StrengthBar";
import ErrBox from "./ErrBox";
import { ROLES, ROLE_MAP, CARGOS_MATRIZ, EMPTY_USER_FORM, traduzirErro } from "./apoio";
import { CARGOS_DA_EQUIPE_NO_JARVAS, JARVAS_PARA, jarvasDoCargoDaEquipe } from "@/features/jarvas/regras/quemUsaOJarvas";
import "./UsuariosTab.css";

export default function UsuariosTab({ sz }) {
  const { users, currentUser, addUser, updateUser, removeUser, rolePermissions, salvarPermissoesCargo } = useSessao();
  // 20270227: para caixa e garçom, quem usa o Jarvas é a escolha do
  // estabelecimento (aba Geral), não a matriz do cargo.
  const { jarvasPara } = useConfig();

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

  const salvar = async ({ cargoConfirmado = false } = {}) => {
    setErro("");
    const name     = sanitizeInput(form.name, 40);
    const username = sanitizeInput(form.username, 30).toLowerCase();

    if (!name)     { setErro("Informe o nome.");     return; }
    if (!username) { setErro("Informe o usuário.");   return; }
    if (!/^[a-z0-9_]+$/.test(username)) { setErro("Usuário: apenas letras, números e _"); return; }

    const jaExiste = users.find(u => u.username === username && u.id !== editId);
    if (jaExiste) { setErro("Esse nome de usuário já está em uso."); return; }

    if (form.role !== "admin") {
      if (proprioCargo.trava) { setErro(proprioCargo.trava); return; }
      if (proprioCargo.pedeConfirmacao && !cargoConfirmado) { setConfirmandoCargo(true); return; }
    }

    // Base = permissões do cargo; o funcionário grava só o OVERRIDE (diferença
    // do cargo) ou null quando segue o cargo. O app mescla cargo ⊕ override.
    const permissions = form.permissions ?? null;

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
        const { error: authErr } = await criarAuthUsuario({ username, password: plainPwd, name, role: form.role });
        if (authErr) { setErro("Usuário criado, mas falha no Auth: " + authErr); setSalvando(false); return; }
      } else {
        const changes = { name, username, role: form.role, permissions };
        if (form.password) {
          // Mesma regra do cadastro: valida a senha que realmente vai ao Auth.
          const plainPwd = sanitizeInput(form.password, 100);
          if (plainPwd !== sanitizeInput(form.confirmPassword, 100)) { setErro("As senhas não coincidem."); setSalvando(false); return; }
          if (senhaCurta(plainPwd)) { setErro(MENSAGEM_SENHA_CURTA); setSalvando(false); return; }
          // Atualiza senha no Supabase Auth
          const editUser = users.find(u => u.id === editId);
          if (editUser?.auth_id) {
            const { error: authErr } = await atualizarSenhaAuth(editUser.auth_id, plainPwd);
            if (authErr) { setErro("Falha ao atualizar senha no Auth: " + authErr); setSalvando(false); return; }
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
      // A RLS só deixa admin remover usuário, e o gerente também vê este botão.
      // Os dois retornos eram jogados fora: o modal fechava, o funcionário
      // continuava na lista e ninguém dizia que nada tinha acontecido.
      // Rodada 1.2 da revisão (X-05): o acesso sai PRIMEIRO, com o cadastro
      // ainda existindo, porque a função do servidor confere o estabelecimento
      // pelo cadastro. Na ordem antiga, o cadastro sumia antes, a função não
      // achava mais nada e sobrava um acesso vivo sem dono.
      if (userDel?.auth_id) {
        const { error: authErr } = await deletarAuthUsuario(userDel.auth_id);
        if (authErr) { setDeleteErro(`Não foi possível excluir: ${authErr}`); return; }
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

  const isAdmin = ehGerencia(currentUser);
  // Só o admin de verdade grava permissões: a RLS de role_permissions e de
  // users (override) exige gastro_role='admin'. Gerente vê, mas não edita
  // (prevenção de erro — Princípio nº 1: não oferecer o que vai falhar).
  const isAdminReal = currentUser?.role === "admin";

  // Mapa EFETIVO de um cargo neste estabelecimento (matriz do tenant ⊕ default
  // do roles.js). Base para o editor de cargo e para o override do funcionário.
  const mapaDoCargo = (role) => rolePermissions?.[role] || getPermissions(role);

  // O que a tela mostra para cada cargo (20270227): para caixa e garçom, a
  // permissão Jarvas é a que a escolha "Quem pode usar o Jarvas" dá, como o
  // banco confere (jarvas_portas_do_login); a matriz gravada não muda.
  const jarvasDaEquipe = (role) => jarvasDoCargoDaEquipe(role, jarvasPara);
  const mapaNaTela = (role) => {
    const daEscolha = jarvasDaEquipe(role);
    return daEscolha === null ? mapaDoCargo(role) : { ...mapaDoCargo(role), jarvas: daEscolha };
  };
  // Com "só a gerência", a permissão Jarvas de caixa e garçom não tem efeito:
  // fica travada também no cadastro da pessoa.
  const jarvasTravadoNaPessoa = (role) =>
    CARGOS_DA_EQUIPE_NO_JARVAS.includes(role) && jarvasPara === JARVAS_PARA.GERENCIA;

  // Base do cargo escolhido no form + acesso efetivo do funcionário (cargo ⊕
  // override). Usados no editor de override dentro do modal.
  const baseCargoForm = mapaNaTela(form.role);
  const efetivoForm   = mesclarPermissoes(baseCargoForm, form.permissions);

  // Liga/desliga uma permissão de um CARGO (persiste na matriz do tenant).
  // Admin fica travado (acesso total); só o admin de verdade edita.
  const toggleCargoPerm = async (role, key) => {
    if (!isAdminReal || role === "admin") return;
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
  const toggleOverridePerm = (key) => {
    if (!isAdminReal) return;
    if (key === "jarvas" && jarvasTravadoNaPessoa(form.role)) return;
    const desejado = { ...efetivoForm, [key]: !efetivoForm[key] };
    let novo = calcularOverride(desejado, baseCargoForm);
    // A exceção Jarvas de caixa e garçom gravada antes continua guardada
    // enquanto o Jarvas está só para a gerência: volta a valer se a escolha
    // voltar para toda a equipe.
    if (key !== "jarvas" && jarvasTravadoNaPessoa(form.role) && form.permissions
        && Object.prototype.hasOwnProperty.call(form.permissions, "jarvas")) {
      novo = { ...(novo ?? {}), jarvas: form.permissions.jarvas };
    }
    setF("permissions", novo);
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
              { role: "gerente", Icon: LuBriefcase, desc: "Gerencia usuários e produtos, visualiza relatórios completos e opera o caixa." },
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
          </div>
        </div>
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
                    const efetivo = mapaNaTela(r.id);
                    const on = !!efetivo[key];
                    // Caixa e garçom no Jarvas: vale a escolha da aba Geral (20270227).
                    const pelaEscolha = key === "jarvas" && jarvasDaEquipe(r.id) !== null;
                    const travado = r.id === "admin" || pelaEscolha; // admin sempre acesso total
                    const editavel = isAdminReal && !travado;
                    const emVoo = salvandoCargo === `${r.id}:${key}`;
                    return (
                      <td key={r.id} className="perm-matriz__cell">
                        <PermCheck
                          on={on}
                          color={r.color}
                          disabled={!editavel || emVoo}
                          locked={travado}
                          onClick={() => toggleCargoPerm(r.id, key)}
                          titulo={pelaEscolha
                            ? "Para caixa e garçom, vale a escolha Quem pode usar o Jarvas, na aba Geral. Para tirar só uma pessoa, desligue no cadastro dela."
                            : travado ? "O administrador tem acesso total (não editável)" : `${on ? "Remover" : "Dar"} acesso: ${PERMISSION_LABELS[key]}`}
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
        {isAdmin && (
          <button
            onClick={abrirNovo}
            className="usuarios-tab__btn-novo"
          >
            + Novo Usuário
          </button>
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
                  {isAdmin && (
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
              <div className="usuarios-tab__ajuda">Apenas letras, números e _ (sem espaços)</div>
            </Field>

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
                    {form.permissions
                      ? "Personalizado, difere do cargo em algumas permissões."
                      : `Segue o cargo ${ROLE_MAP[form.role]?.label ?? form.role}. Ajuste abaixo só se precisar de exceções.`}
                  </div>
                </div>
                {form.permissions && isAdminReal && (
                  <button type="button" className="perm-override__reset" onClick={() => setF("permissions", null)}>
                    Seguir o cargo
                  </button>
                )}
              </div>
              <div className="perm-override__grid">
                {PERMISSION_KEYS.map(key => {
                  const travadoPelaEscolha = key === "jarvas" && jarvasTravadoNaPessoa(form.role);
                  const on = travadoPelaEscolha ? false : !!efetivoForm[key];
                  const custom = !!form.permissions && Object.prototype.hasOwnProperty.call(form.permissions, key);
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={!isAdminReal || travadoPelaEscolha}
                      onClick={() => toggleOverridePerm(key)}
                      title={travadoPelaEscolha
                        ? "O Jarvas está só para a gerência neste estabelecimento. Para liberar caixa e garçom, mude em Geral, Quem pode usar o Jarvas."
                        : PERMISSION_DESCRICOES[key]}
                      aria-pressed={on}
                      className={`perm-override__item${on ? " perm-override__item--on" : ""}${custom ? " perm-override__item--custom" : ""}`}
                    >
                      <span className="perm-override__check">{on ? "✓" : "—"}</span>
                      <span className="perm-override__label">{PERMISSION_LABELS[key]}</span>
                    </button>
                  );
                })}
              </div>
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
