import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useCadastrosAdministrativos, AVISO_DA_CARGA } from "@/features/admin/hooks/useCadastrosAdministrativos";
import { mesmoNome, reconhecerFornecedor } from "@/features/admin/regras/fornecedor";
import { useSessao, useCatalogo } from "@/context/AppContext";
import { useResponsive } from "@/utils/hooks";
// O dia UTC vira às 21h de Brasília: a compra aberta à noite já nascia datada
// de amanhã.
import { getSizes } from "@/constants/sizes";
import {
  LuArrowLeft
} from "react-icons/lu";
import NotasFiscaisTab from "@/features/estoque/desktop/NotasFiscaisTab";
import ImpostosAdmin from "@/features/fiscal/desktop/ImpostosAdmin";
// TD015: as linhas de ingrediente e de item de compra são adicionadas e removidas
// do meio da lista, então precisam de identidade própria. Não confundir com o `uid`
// local deste arquivo, que é id de entidade (a ficha, a compra) e vai para o banco.
// O `novoUid` daqui é chave de renderização, e sai do objeto antes de gravar.
import "./AdminView.css";
import FichasTecnicasTab from "./FichasTecnicasTab";
import FornecedoresTab from "./FornecedoresTab";
import ComprasTab from "./ComprasTab";
import GradeInicial from "./GradeInicial";
import { uid, FORN_VAZIO, SECOES } from "./apoio";

// ── Helpers ───────────────────────────────────────────────────────

/** Cada pessoa abre a própria Gestão: o que a anterior leu, abriu ou tentou gravar neste aparelho não passa adiante. */
export default function AdminView() {
  const { currentUser } = useSessao();
  return <Gestao key={currentUser?.id} />;
}

function Gestao() {
  const { width } = useResponsive();
  const sz = getSizes(width);
  const navigate = useNavigate();
  const { currentUser } = useSessao();
  const { products, estoque } = useCatalogo();

  // Atalhos para telas próprias só aparecem para quem tem a permissão da
  // tela de destino (as abas internas ficam sempre visíveis).
  const secoesVisiveis = SECOES.filter(s => !s.perm || currentUser?.permissions?.[s.perm]);

  // "Ir para" de um manual que ensina uma seção daqui: o endereço chega dizendo qual, e a
  // Gestão já abre nela (rodada 341). Seção que não existe ou que a pessoa não vê, a grade.
  // A conferência é a cada desenho: a tela recarregada nasce com as permissões guardadas na
  // aba, e as do cadastro chegam depois.
  const { state } = useLocation();
  const [secao, setSecao] = useState(state?.secao ?? null);
  const secaoAberta = secoesVisiveis.some(s => s.id === secao && !s.to) ? secao : null;
  const {
    cadastros, notasFiscaisCount, loading, leituraFalhou, tentando, tentarDeNovo, mudar, trocarLista,
  } = useCadastrosAdministrativos();
  const { fichas_tecnicas: fichas, fornecedores, compras, impostos } = cadastros;
  // Os custos dos pratos estão sendo gravados na aba da nota (rodada 233): sair
  // no meio desmontaria o quadro, e uma recusa do banco passaria sem aviso.
  const [gravandoCustos, setGravandoCustos] = useState(false);

  const excluir = (chave, item) => mudar(chave, { antes: item, depois: null });

  // Quem já está no banco não entra outra vez, e a lista da tela pode não saber
  // dele: a carga falhou, outro aparelho cadastrou, ou a gravação chegou e só a
  // resposta se perdeu. O `id` é o de quem ficou no cadastro: é por ele que a
  // nota escolhe o fornecedor, porque matriz e filial têm o mesmo nome.
  const cadastrarFornecedorDaNota = async (forn) => {
    const novo = { ...FORN_VAZIO, ...forn, id: uid() };
    const { error, mensagem, existente } = await mudar("fornecedores", { antes: null, depois: novo, reconhecer: reconhecerFornecedor });
    if (error) return { error, mensagem };
    if (existente && !mesmoNome(existente.nome, forn.nome)) {
      return {
        error: { message: "CNPJ já cadastrado" },
        mensagem: `Este CNPJ já está cadastrado como "${existente.nome}". Nada foi cadastrado de novo: toque em Cancelar e escolha esse nome na busca de fornecedor.`,
      };
    }
    return { error: null, id: (existente ?? novo).id };
  };

  const secaoAtual = SECOES.find(s => s.id === secaoAberta);

  return (
    <div className="admin-view" style={{ "--admin-pad": `${sz.pad}px` }}>
      <div className="admin-view__header">
        <div className="admin-view__header-topo">
          {secaoAberta && (
            <button
              onClick={() => setSecao(null)}
              disabled={gravandoCustos}
              className="admin-view__btn-voltar"
            >
              <LuArrowLeft size={15} /> Voltar
            </button>
          )}
          <div>
            <div className="admin-view__titulo">{secaoAtual ? secaoAtual.label : "Gestão"}</div>
            <div className="admin-view__subtitulo">
              {secaoAtual ? secaoAtual.desc : "Selecione uma área para gerenciar"}
            </div>
          </div>
        </div>
      </div>

      <div className="admin-view__conteudo">
        {leituraFalhou && (
          <div className="admin-view__erro" role="alert">
            {AVISO_DA_CARGA}
            <button type="button" className="admin-view__btn-recarregar" onClick={tentarDeNovo} disabled={tentando}>
              {tentando ? "Carregando..." : "Tentar de novo"}
            </button>
          </div>
        )}
        {loading ? (
          <div className="admin-view__carregando">Carregando...</div>
        ) : !secaoAberta ? (
          <GradeInicial sz={sz} secoes={secoesVisiveis} onSelecionar={setSecao} onNavegar={navigate} semLeitura={leituraFalhou} fichas={fichas} fornecedores={fornecedores} compras={compras} impostos={impostos} notasFiscaisCount={notasFiscaisCount} />
        ) : (
          <>
            {secaoAberta === "fichas"       && <FichasTecnicasTab sz={sz} fichas={fichas}             semLeitura={leituraFalhou} products={products} estoque={estoque} onSave={mudar} onDelete={excluir} />}
            {secaoAberta === "fornecedores" && <FornecedoresTab   sz={sz} fornecedores={fornecedores} semLeitura={leituraFalhou} onSave={mudar} onDelete={excluir} />}
            {secaoAberta === "compras"      && <ComprasTab        sz={sz} compras={compras}           semLeitura={leituraFalhou} fornecedores={fornecedores} onSave={mudar} onDelete={excluir} />}
            {secaoAberta === "impostos"     && <ImpostosAdmin      sz={sz} />}
            {secaoAberta === "notas_fiscais" && (
              <NotasFiscaisTab
                sz={sz}
                fornecedores={fornecedores}
                onAddFornecedor={cadastrarFornecedorDaNota}
                onFichasAtualizadas={(lista) => trocarLista("fichas_tecnicas", lista)}
                onAbrirFichas={() => setSecao("fichas")}
                gravandoCustos={gravandoCustos}
                onGravandoCustos={setGravandoCustos}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
