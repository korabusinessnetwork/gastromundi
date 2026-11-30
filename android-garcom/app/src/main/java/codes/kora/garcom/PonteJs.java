package codes.kora.garcom;

import android.webkit.JavascriptInterface;

/**
 * A ponte estreita entre as páginas locais (assets) e o Java. Fica exposta como
 * window.KoraGarcom. Toda chamada vinda de página que não seja local é ignorada,
 * para o Palm (online ou da Ponte) não conseguir parear nem desparear o celular.
 * Nenhum método devolve o token.
 */
final class PonteJs {

    private final MainActivity tela;

    PonteJs(MainActivity tela) {
        this.tela = tela;
    }

    /** Lista dos Kora Printer achados, em JSON: [{"id":"...","nome":"..."|null}]. */
    @JavascriptInterface
    public String achados() {
        if (!tela.paginaLocal) return "[]";
        return tela.achadosEmJson();
    }

    /** Pede o pareamento; a resposta chega em window.aoParear({ok, mensagem, nome}). */
    @JavascriptInterface
    public void parear(String id, String codigo) {
        if (!tela.paginaLocal) return;
        tela.parear(id, codigo);
    }

    /** Nome do estabelecimento pareado, ou texto vazio. */
    @JavascriptInterface
    public String estabelecimento() {
        if (!tela.paginaLocal) return "";
        return tela.nomeDoEstabelecimento();
    }

    @JavascriptInterface
    public void tentarAgora() {
        if (!tela.paginaLocal) return;
        tela.tentarAgora();
    }

    @JavascriptInterface
    public void trocarEstabelecimento() {
        if (!tela.paginaLocal) return;
        tela.pedirTrocaDeEstabelecimento();
    }
}
