import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { useState } from "react";
import { createPortal } from "react-dom";
import {
  LuX
} from "react-icons/lu";
import {
  atualizarCliente, validarCadastroCliente, registrarAcessoDocumento
} from "@/features/clientes/dados/clientes";
import { mensagemDaEdicaoRecusada, campoEmBrancoNaEdicao } from "@/features/clientes/regras/clienteComFiado";
import { apenasDigitos, validarDocumento, formatarDocumento } from "@/lib/documento";
import { mascararTelefone, telefoneValido } from "@/lib/telefone";
import CampoDocumento from "@/components/shared/CampoDocumento";
import DocumentoProtegido from "@/components/shared/DocumentoProtegido";

/**
 * Edição de um cliente já cadastrado — mesmos campos do cadastro rápido
 * (nome + telefone obrigatórios; CPF/CNPJ, endereço e observações opcionais).
 * Abre por cima do detalhe e, ao salvar, devolve a linha atualizada via
 * `onSalvo` para a tela refletir na hora, sem recarregar a lista. Botão
 * "Salvar" só habilita quando o cadastro é válido (previne erro, princípio nº 1).
 *
 * CPF já cadastrado não abre no campo (ajuste da revisão de segurança da rodada
 * 220): o Editar aparece para todo cargo, e o campo vinha preenchido com o CPF
 * inteiro, sem deixar o registro de quem viu. Agora o CPF aparece oculto, como
 * no detalhe; a gerência abre o número inteiro pelo Ver, que fica registrado, e
 * quem precisa corrigir toca em "Trocar CPF" e digita o novo. Sem a troca, o
 * documento nem vai para o banco ao salvar. CNPJ é de empresa e continua no
 * campo, como o DocumentoProtegido já mostra.
 *
 * Rodada 313: nome e telefone em branco travam o Salvar e a tela diz por quê,
 * embaixo do campo; o nome sem nenhuma letra nem algarismo também (ajuste da
 * revisão), com o mesmo critério do banco. O banco recusa, para quem não é da
 * gerência, deixar qualquer cliente sem nome ou com telefone inválido (GMK02);
 * a recusa dele aparece com a frase dele, e o texto técnico vira a frase geral.
 */
export default function ClienteEdicao({ cliente, usuario, podeVerDocumento = false, onClose, onSalvo }) {
  const cpfProtegido = Boolean(cliente.documento) && cliente.documento_tipo !== "cnpj";
  const [nome, setNome] = useState(cliente.nome ?? "");
  const [telefone, setTelefone] = useState(mascararTelefone(cliente.telefone ?? ""));
  const [docTipo, setDocTipo] = useState(cliente.documento_tipo === "cnpj" ? "cnpj" : "cpf");
  const [trocandoDocumento, setTrocandoDocumento] = useState(!cpfProtegido);
  const [documento, setDocumento] = useState(
    !cpfProtegido && cliente.documento ? formatarDocumento(cliente.documento, cliente.documento_tipo) : "",
  );
  const [endereco, setEndereco] = useState(cliente.endereco ?? "");
  const [obs, setObs] = useState(cliente.observacoes ?? "");
  // A coluna é `date`: o Postgres devolve "AAAA-MM-DD", que é exatamente o
  // que o <input type="date"> espera, sem conversão e sem fuso no meio.
  const [nascimento, setNascimento] = useState(String(cliente.data_nascimento ?? "").slice(0, 10));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null);

  // Ao trocar cpf↔cnpj, remascara os dígitos já digitados no novo formato.
  const trocarDocTipo = (tipo) => {
    setDocTipo(tipo);
    setDocumento((atual) => formatarDocumento(atual, tipo));
  };

  // Desistir da troca: volta ao CPF oculto, e o campo digitado se perde.
  const manterDocumento = () => {
    setTrocandoDocumento(false);
    setDocumento("");
    setDocTipo("cpf");
  };

  const docInvalido = apenasDigitos(documento).length > 0 && !validarDocumento(documento, docTipo);
  const telefoneInvalido = telefone.trim().length > 0 && !telefoneValido(telefone);
  const { valido } = validarCadastroCliente({ nome, telefone, documento, documentoTipo: docTipo });
  const emBranco = campoEmBrancoNaEdicao({ nome, telefone });
  const bloqueado = salvando || !valido;

  const handleSalvar = async () => {
    if (bloqueado) return;
    setSalvando(true);
    setErro(null);
    const dados = { nome, telefone, endereco, observacoes: obs, dataNascimento: nascimento };
    // Sem a troca, o documento não vai: o banco fica com o que já tinha.
    if (trocandoDocumento) {
      dados.documento = documento;
      dados.documentoTipo = docTipo;
    }
    const { data, error } = await atualizarCliente(cliente.id, dados, usuario);
    setSalvando(false);
    if (error) { setErro(mensagemDaEdicaoRecusada(error)); return; }
    onSalvo(data);
  };

  return createPortal(
    <div {...fecharAoClicarFora(onClose)} className="clientes-view__overlay clientes-view__overlay--edicao">
      <div className="clientes-view__modal">
        <div className="clientes-view__modal-topo">
          <div className="clientes-view__modal-titulo">Editar cliente</div>
          <button aria-label="Fechar" onClick={onClose} className="clientes-view__modal-fechar">
            <LuX size={18} />
          </button>
        </div>

        <div className="clientes-view__campos">
          <div>
            <label className="clientes-view__label">Nome</label>
            <input
              autoFocus
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Nome do cliente"
              aria-invalid={Boolean(emBranco.nome)}
              className="clientes-view__input"
            />
            {emBranco.nome && (
              <div className="clientes-view__hint-campo">{emBranco.nome}</div>
            )}
          </div>
          <div>
            <label className="clientes-view__label">Telefone</label>
            <input
              value={telefone}
              onChange={(e) => setTelefone(mascararTelefone(e.target.value))}
              placeholder="(00) 00000-0000"
              inputMode="numeric"
              aria-invalid={telefoneInvalido || Boolean(emBranco.telefone)}
              className="clientes-view__input"
            />
            {telefoneInvalido && (
              <div className="clientes-view__hint-campo">Telefone incompleto, informe DDD e número.</div>
            )}
            {emBranco.telefone && (
              <div className="clientes-view__hint-campo">{emBranco.telefone}</div>
            )}
          </div>
          {trocandoDocumento ? (
            <div>
              <CampoDocumento
                tipo={docTipo}
                valor={documento}
                onTipo={trocarDocTipo}
                onValor={setDocumento}
                invalido={docInvalido}
                autoFocus={cpfProtegido}
              />
              {cpfProtegido && (
                <div className="clientes-view__documento-troca">
                  <span className="clientes-view__ajuda-campo">
                    Digite o documento novo. Em branco, o documento sai do cadastro ao salvar.
                  </span>
                  <button type="button" onClick={manterDocumento} className="clientes-view__btn-documento">
                    Manter o atual
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div>
              <div className="clientes-view__label">CPF / CNPJ</div>
              <div className="clientes-view__documento-atual">
                <DocumentoProtegido
                  documento={cliente.documento}
                  tipo={cliente.documento_tipo}
                  podeRevelar={podeVerDocumento}
                  onRevelar={() => registrarAcessoDocumento(cliente.id, usuario)}
                />
                <button
                  type="button"
                  onClick={() => setTrocandoDocumento(true)}
                  className="clientes-view__btn-documento"
                >
                  Trocar CPF
                </button>
              </div>
            </div>
          )}
          <div>
            <label className="clientes-view__label">Data de nascimento <span className="clientes-view__label-opcional">(opcional)</span></label>
            <input
              type="date"
              value={nascimento}
              onChange={(e) => setNascimento(e.target.value)}
              max={new Date().toISOString().slice(0, 10)}
              aria-label="Data de nascimento"
              className="clientes-view__input"
            />
          </div>
          <div>
            <label className="clientes-view__label">Endereço <span className="clientes-view__label-opcional">(para delivery, opcional)</span></label>
            <input
              value={endereco}
              onChange={(e) => setEndereco(e.target.value)}
              placeholder="Rua, número, bairro..."
              className="clientes-view__input"
            />
          </div>
          <div>
            <label className="clientes-view__label">Observações <span className="clientes-view__label-opcional">(opcional)</span></label>
            <input
              value={obs}
              onChange={(e) => setObs(e.target.value)}
              placeholder="Ex: sem cebola, apto 302..."
              className="clientes-view__input"
            />
          </div>
        </div>

        {erro && <div className="clientes-view__erro-form">{erro}</div>}

        <div className="clientes-view__modal-botoes">
          <button onClick={onClose} className="clientes-view__btn-cancelar">
            Cancelar
          </button>
          <button
            onClick={handleSalvar}
            disabled={bloqueado}
            className="clientes-view__btn-confirmar"
          >
            {salvando ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
