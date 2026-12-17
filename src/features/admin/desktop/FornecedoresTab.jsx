import { useState, useEffect } from "react";
import {
  LuPencil, LuTrash2, LuTruck
} from "react-icons/lu";
import Field from "./Field";
import Inp from "./Inp";
import Txta from "./Txta";
import ModalBase from "./ModalBase";
import DeleteConfirm from "./DeleteConfirm";
import CardBtn from "./CardBtn";
import EmptyMsg from "./EmptyMsg";
import AddBtn from "./AddBtn";
import { uid, FORN_VAZIO } from "./apoio";

export default function FornecedoresTab({ fornecedores, onSave, onDelete }) {
  const [form,     setForm]     = useState(null);
  const [saving,   setSaving]   = useState(false);
  const [deleteId, setDeleteId] = useState(null);
  // Recusa do banco aparece dentro da janela aberta (varredura de 2026-12-16,
  // item 6). Some ao abrir outra janela ou fechar esta.
  const [erro, setErro] = useState("");
  const [erroExcluir, setErroExcluir] = useState("");
  useEffect(() => { setErro(""); }, [form?.id]);
  useEffect(() => { setErroExcluir(""); }, [deleteId]);

  const abrirNovo   = () => setForm({ ...FORN_VAZIO, id: uid() });
  const abrirEditar = (f) => setForm({ ...f });
  const fechar      = () => setForm(null);
  const setF = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const salvar = async () => {
    if (!form?.nome?.trim()) return;
    setSaving(true);
    setErro("");
    const nova = [...fornecedores.filter(f => f.id !== form.id), { ...form, nome: form.nome.trim() }];
    const { error, mensagem } = await onSave("fornecedores", nova);
    setSaving(false);
    if (error) { setErro(mensagem ?? "Não deu para salvar. A alteração não foi gravada, tente de novo."); return; }
    fechar();
  };

  const excluir = async () => {
    setErroExcluir("");
    const { error, mensagem } = await onDelete("fornecedores", fornecedores.filter(f => f.id !== deleteId));
    if (error) { setErroExcluir(mensagem ?? "Não deu para excluir. Nada foi apagado, tente de novo."); return; }
    setDeleteId(null);
  };

  return (
    <div>
      <div className="admin__aba-header">
        <div className="admin__aba-contagem">{fornecedores.length} fornecedor{fornecedores.length !== 1 ? "es" : ""}</div>
        <AddBtn onClick={abrirNovo} label="Novo Fornecedor" />
      </div>

      {fornecedores.length === 0 ? (
        <EmptyMsg icon={LuTruck} msg="Nenhum fornecedor cadastrado" />
      ) : (
        <div className="admin__tabela-moldura">
          <table className="admin__tabela">
            <thead>
              <tr className="admin__thead-tr">
                {["Nome", "Categoria", "Contato", "Telefone", ""].map((h, i) => (
                  // TD015: cabeçalho literal da tabela de fichas, não vem de dado.
                  <th key={i} className="admin__th">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {fornecedores.map(f => (
                <tr key={f.id} className="admin__tr">
                  <td className="admin__td admin__td--forte">{f.nome}</td>
                  <td className="admin__td">
                    {f.categoria
                      ? <span className="admin__tag">{f.categoria}</span>
                      : <span className="admin__vazio-celula">—</span>}
                  </td>
                  <td className="admin__td admin__td--simples admin__td--apagado">{f.contato || "—"}</td>
                  <td className="admin__td admin__td--simples admin__td--apagado">{f.telefone || "—"}</td>
                  <td className="admin__td admin__td--direita">
                    <div className="admin__acoes-linha">
                      <CardBtn onClick={() => abrirEditar(f)}><LuPencil size={12} /> Editar</CardBtn>
                      <CardBtn onClick={() => setDeleteId(f.id)}><LuTrash2 size={12} /></CardBtn>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {form && (
        <ModalBase erro={erro} title={fornecedores.find(f => f.id === form.id) ? "Editar Fornecedor" : "Novo Fornecedor"} onClose={fechar} onSave={salvar} saving={saving}>
          <div className="admin__form-duas-colunas">
            <Field label="Nome *"><Inp value={form.nome} onChange={v => setF("nome", v)} placeholder="Nome do fornecedor" /></Field>
            <Field label="Categoria"><Inp value={form.categoria} onChange={v => setF("categoria", v)} placeholder="Ex: Bebidas, Carnes..." /></Field>
          </div>
          <div className="admin__form-duas-colunas">
            <Field label="CNPJ"><Inp value={form.cnpj ?? ""} onChange={v => setF("cnpj", v)} placeholder="00.000.000/0000-00" /></Field>
            <Field label="Contato"><Inp value={form.contato} onChange={v => setF("contato", v)} placeholder="Nome do responsável" /></Field>
          </div>
          <div className="admin__form-duas-colunas">
            <Field label="Telefone"><Inp value={form.telefone} onChange={v => setF("telefone", v)} placeholder="(00) 00000-0000" /></Field>
            <Field label="E-mail"><Inp type="email" value={form.email} onChange={v => setF("email", v)} placeholder="email@fornecedor.com" /></Field>
          </div>
          <Field label="Observações"><Txta value={form.observacoes} onChange={v => setF("observacoes", v)} placeholder="Prazo de entrega, condições de pagamento..." rows={3} /></Field>
        </ModalBase>
      )}

      {deleteId && (
        <DeleteConfirm erro={erroExcluir} msg={<><strong>{fornecedores.find(f => f.id === deleteId)?.nome}</strong> será removido permanentemente.</>} onCancel={() => setDeleteId(null)} onConfirm={excluir} />
      )}
    </div>
  );
}

// ── Aba: Compras ──────────────────────────────────────────────────
