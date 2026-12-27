import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LuX, LuImage, LuPencil, LuTrash2, LuTriangleAlert } from "react-icons/lu";
import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { enviarFotoProduto, ACCEPT_IMAGEM } from "@/features/delivery/dados/deliveryFotos";
import { atualizarComboDelivery } from "@/features/delivery/dados/combosDelivery";
import { camposComboDelivery, DESCRICAO_MAX } from "@/features/delivery/regras/comboDelivery";
import { srcDaFoto } from "@/features/delivery/regras/fotoDoDelivery";

// Como o combo aparece no cardápio online: foto e descrição. Nome, preço e
// o que vem nele são de Cadastro Produtos, aba Combos, e a janela diz isso logo em
// cima, para ninguém procurar aqui o campo de preço.
//
// A foto vai para a mesma pasta do estabelecimento que as fotos de produto,
// com o nome do combo (`combo-<id>.jpg`): trocar sobrescreve, sem sobra.
export default function ModalComboDelivery({ combo, tenant, onFechar, onSalvo }) {
  const tituloId = useId();
  const descricaoId = useId();
  const [descricao, setDescricao] = useState(combo.descricao ?? "");
  const [fotoUrl, setFotoUrl] = useState(combo.foto_url ?? "");
  const [fotoFile, setFotoFile] = useState(null);
  const [fotoPreview, setFotoPreview] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const fotoInputRef = useRef(null);

  useEffect(() => () => { if (fotoPreview) URL.revokeObjectURL(fotoPreview); }, [fotoPreview]);

  const escolherFoto = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type?.startsWith("image/")) return setErro("Escolha um arquivo de imagem.");
    setErro("");
    setFotoFile(file);
    setFotoPreview(URL.createObjectURL(file));
  };

  const removerFoto = () => {
    setFotoFile(null);
    setFotoPreview("");
    setFotoUrl("");
  };

  // Só endereço de imagem que o navegador não executa vai para o src.
  const srcFoto = srcDaFoto(fotoPreview || fotoUrl);
  const temFoto = !!srcFoto;

  const salvar = async () => {
    if (salvando) return;
    setErro("");
    setSalvando(true);
    let foto = fotoUrl || null;
    if (fotoFile) {
      const { url, error } = await enviarFotoProduto({ file: fotoFile, tenantId: tenant?.id, produtoId: `combo-${combo.id}` });
      if (error) {
        setSalvando(false);
        setErro(error.message || "Não foi possível enviar a foto.");
        return;
      }
      foto = url;
    }
    const campos = camposComboDelivery({ foto_url: foto, descricao });
    const { error } = await atualizarComboDelivery(combo.id, campos);
    setSalvando(false);
    if (error) {
      setErro(error.message || "Não foi possível salvar o combo.");
      return;
    }
    onSalvo(campos);
  };

  return createPortal(
    <div className="delivery-view__overlay" {...fecharAoClicarFora(onFechar)}>
      <div className="delivery-view__modal" role="dialog" aria-modal="true" aria-labelledby={tituloId}>
        <div className="delivery-view__modal-topo">
          <div className="delivery-view__modal-titulo" id={tituloId}>{combo.nome} no cardápio online</div>
          <button aria-label="Fechar" onClick={onFechar} className="delivery-view__modal-fechar">
            <LuX size={18} />
          </button>
        </div>

        <div className="delivery-view__aviso delivery-view__aviso--info">
          Nome, preço e o que vem no combo mudam em Cadastro Produtos, aba Combos. Aqui
          você ajusta como ele aparece no site.
        </div>

        <div className="delivery-view__campo">
          <span className="delivery-view__label">
            <LuImage size={13} className="delivery-view__label-icone" />
            Foto do combo
          </span>
          <div className="delivery-view__foto-upload">
            <input
              ref={fotoInputRef}
              type="file"
              accept={ACCEPT_IMAGEM}
              onChange={escolherFoto}
              className="delivery-view__foto-input"
              aria-label="Escolher foto do combo"
            />
            <div className="delivery-view__foto-alvo-wrap">
              <button
                type="button"
                className="delivery-view__foto-alvo"
                onClick={() => fotoInputRef.current?.click()}
                title="Clique para escolher a foto"
                aria-label={temFoto ? "Trocar a foto do combo" : "Enviar uma foto do combo"}
              >
                {temFoto ? (
                  <img className="delivery-view__foto-preview" src={srcFoto} alt="Prévia da foto do combo" />
                ) : (
                  <div className="delivery-view__foto-vazia">
                    <LuImage size={26} />
                  </div>
                )}
                <span className="delivery-view__foto-editar">
                  <LuPencil size={12} color="#fff" />
                </span>
              </button>
            </div>
            <span className="delivery-view__hint">
              Clique na foto para enviar do celular ou do computador. Ajustamos o tamanho automaticamente.
            </span>
            {temFoto && (
              <button type="button" onClick={removerFoto} className="delivery-view__btn delivery-view__btn--sm">
                <LuTrash2 size={14} /> Remover foto
              </button>
            )}
          </div>
        </div>

        <div className="delivery-view__campo">
          <label className="delivery-view__label" htmlFor={descricaoId}>Descrição</label>
          <textarea
            id={descricaoId}
            className="delivery-view__textarea"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="Ex: X-Salada, batata média e refrigerante lata. Serve uma pessoa."
            maxLength={DESCRICAO_MAX}
          />
          <span className="delivery-view__hint">
            Em branco, o site mostra o que vem no combo.
          </span>
        </div>

        {erro && (
          <div className="delivery-view__aviso delivery-view__aviso--erro">
            <LuTriangleAlert size={14} className="gm-icone-texto" aria-hidden="true" /> {erro}
          </div>
        )}

        <div className="delivery-view__modal-botoes">
          <button onClick={onFechar} className="delivery-view__btn delivery-view__btn--secundario">Cancelar</button>
          <button onClick={salvar} disabled={salvando} className="delivery-view__btn delivery-view__btn--primario">
            {salvando ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
