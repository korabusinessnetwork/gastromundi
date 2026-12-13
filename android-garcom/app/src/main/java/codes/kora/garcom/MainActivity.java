package codes.kora.garcom;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;

/**
 * A única tela do app: um WebView que mostra ou as páginas locais (procurar e parear,
 * sem conexão) ou o Palm, online ou da Ponte, conforme o contrato, seção 3.
 */
public class MainActivity extends Activity implements Descoberta.Ouvinte {

    static final String ACAO_TROCAR = "codes.kora.garcom.TROCAR";

    private static final String PREFIXO_LOCAL = "file:///android_asset/";
    private static final String PAGINA_PROCURAR = PREFIXO_LOCAL + "procurar.html";
    private static final String PAGINA_SEM_CONEXAO = PREFIXO_LOCAL + "sem-conexao.html";

    /** De quanto em quanto tempo a tela sem conexão tenta de novo sozinha. */
    private static final long PASSO_MS = 5_000L;
    /** De quanto em quanto tempo, no Palm da Ponte, testa se a internet voltou. */
    private static final long VOLTA_ONLINE_MS = 30_000L;
    /** Um Kora Printer some da lista se ficar este tempo sem anunciar. */
    private static final long IDADE_NA_LISTA_MS = 10_000L;
    private static final Pattern CODIGO = Pattern.compile("^\\d{6}$");
    private static final Pattern ID_VALIDO = Pattern.compile("^[0-9a-f]{12}$");

    private enum Tela { PROCURAR, ONLINE, PONTE, SEM_CONEXAO }

    private final Handler principal = new Handler(Looper.getMainLooper());
    private final ExecutorService fundo = Executors.newCachedThreadPool();
    private final AtomicBoolean conferindoEndereco = new AtomicBoolean(false);
    private final AtomicBoolean verificando = new AtomicBoolean(false);

    private WebView web;
    private Descoberta descoberta;
    private ConnectivityManager conectividade;
    private volatile Pareamento pareamento;
    private Tela tela;
    private boolean limparHistorico;
    private long ultimaTentativaOnline;

    /** true quando a página aberta é uma das páginas locais do app. Lido pela PonteJs. */
    volatile boolean paginaLocal;

    private final Runnable tique = new Runnable() {
        @Override
        public void run() {
            verificar(false);
            principal.postDelayed(this, PASSO_MS);
        }
    };

    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        conectividade = getSystemService(ConnectivityManager.class);
        descoberta = new Descoberta(this, this);
        pareamento = Pareamento.carregar(this);

        web = new WebView(this);
        web.setBackgroundColor(0xFF0B0D14);
        WebSettings ajustes = web.getSettings();
        ajustes.setJavaScriptEnabled(true);
        ajustes.setDomStorageEnabled(true);
        ajustes.setMediaPlaybackRequiresUserGesture(false);
        ajustes.setAllowFileAccess(false);
        ajustes.setAllowContentAccess(false);
        ajustes.setUserAgentString(ajustes.getUserAgentString() + " KoraGarcom/1.0");
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new Cliente());
        web.addJavascriptInterface(new PonteJs(this), "KoraGarcom");
        setContentView(web);

        escolherTela();
        tratarIntencao(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intencao) {
        super.onNewIntent(intencao);
        setIntent(intencao);
        tratarIntencao(intencao);
    }

    @Override
    protected void onStart() {
        super.onStart();
        descoberta.iniciar();
        principal.removeCallbacks(tique);
        principal.postDelayed(tique, PASSO_MS);
    }

    @Override
    protected void onStop() {
        principal.removeCallbacks(tique);
        descoberta.parar();
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        principal.removeCallbacksAndMessages(null);
        fundo.shutdownNow();
        if (web != null) {
            web.removeJavascriptInterface("KoraGarcom");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    private void tratarIntencao(Intent intencao) {
        if (intencao != null && ACAO_TROCAR.equals(intencao.getAction())) {
            intencao.setAction(Intent.ACTION_MAIN);
            pedirTrocaDeEstabelecimento();
        }
    }

    // ---------- Qual tela abrir (contrato, seção 3) ----------

    private void escolherTela() {
        Pareamento p = pareamento;
        if (p == null) {
            abrirProcurar();
        } else if (p.origem != null && redeComInternet() != null) {
            abrirOnline();
        } else if (p.ip != null) {
            abrirPonte();
        } else {
            abrirSemConexao();
        }
    }

    private void abrirProcurar() {
        tela = Tela.PROCURAR;
        prenderNaRede(null);
        carregar(PAGINA_PROCURAR);
    }

    private void abrirOnline() {
        tela = Tela.ONLINE;
        prenderNaRede(null);
        carregar(pareamento.palmOnline());
    }

    private void abrirPonte() {
        tela = Tela.PONTE;
        ultimaTentativaOnline = SystemClock.elapsedRealtime();
        // Com Wi-Fi sem internet, o WebView precisa sair pelo Wi-Fi para achar a Ponte.
        prenderNaRede(redeWifi());
        carregar(pareamento.palmDaPonte());
    }

    private void abrirSemConexao() {
        tela = Tela.SEM_CONEXAO;
        prenderNaRede(null);
        carregar(PAGINA_SEM_CONEXAO);
    }

    private void carregar(String endereco) {
        if (web == null) return;
        limparHistorico = true;
        paginaLocal = endereco.startsWith(PREFIXO_LOCAL);
        web.loadUrl(endereco);
    }

    /** A página principal não carregou por erro de rede. */
    private void aoFalharCarregamento() {
        if (pareamento == null) return;
        if (tela == Tela.ONLINE) {
            if (pareamento.ip != null) abrirPonte();
            else abrirSemConexao();
        } else if (tela == Tela.PONTE) {
            abrirSemConexao();
        }
    }

    /**
     * Na tela sem conexão, tenta a internet e a Ponte a cada passo. No Palm da Ponte,
     * testa a cada 30 segundos se a internet voltou para abrir o Palm online.
     */
    private void verificar(boolean agora) {
        final Pareamento p = pareamento;
        final Tela naTela = tela;
        if (p == null) return;
        if (naTela == Tela.PONTE) {
            long instante = SystemClock.elapsedRealtime();
            if (p.origem == null || (!agora && instante - ultimaTentativaOnline < VOLTA_ONLINE_MS)) return;
            ultimaTentativaOnline = instante;
        } else if (naTela != Tela.SEM_CONEXAO) {
            return;
        }
        if (!verificando.compareAndSet(false, true)) return;
        final String origem = p.origem;
        final String baseDaPonte = p.ip != null ? p.baseDaPonte() : null;
        fundo.execute(() -> {
            try {
                Network internet = redeComInternet();
                if (origem != null && internet != null && Rede.responde(origem, internet, 4000)) {
                    principal.post(() -> {
                        if (tela == naTela && pareamento == p) abrirOnline();
                    });
                    return;
                }
                if (naTela == Tela.SEM_CONEXAO && baseDaPonte != null
                        && Rede.ponteDeSaude(baseDaPonte, redeWifi(), 3000)) {
                    principal.post(() -> {
                        if (tela == naTela && pareamento == p) abrirPonte();
                    });
                }
            } finally {
                verificando.set(false);
            }
        });
    }

    void tentarAgora() {
        principal.post(() -> verificar(true));
    }

    // ---------- Descoberta ----------

    @Override
    public void aoOuvir(KoraPrinter printer) {
        principal.post(() -> aoAcharNaRede(printer));
    }

    private void aoAcharNaRede(KoraPrinter printer) {
        Pareamento p = pareamento;
        if (p == null || !p.id.equals(printer.id)) return;
        boolean mudou = !printer.ip.equals(p.ip) || printer.porta != p.porta;
        if (!mudou) {
            // O anúncio prova que a Ponte está viva: sem conexão, abre o Palm da Ponte.
            if (tela == Tela.SEM_CONEXAO) abrirPonte();
            return;
        }
        // Rodada 0.5 da revisão (P-01): qualquer aparelho do Wi-Fi pode anunciar
        // o mesmo id. O endereço novo só vale depois de provar que conhece a
        // chave da casa; sem isso, o anúncio é ignorado e nada sai do celular.
        if (!conferindoEndereco.compareAndSet(false, true)) return;
        fundo.execute(() -> {
            boolean legitimo = Rede.provaDaPonte(printer.ip, printer.porta, p.token, p.aparelho, redeWifi(), 3000);
            principal.post(() -> {
                conferindoEndereco.set(false);
                if (!legitimo || pareamento != p) return;
                p.ip = printer.ip;
                p.porta = printer.porta;
                p.salvar(this);
                if (tela == Tela.SEM_CONEXAO || tela == Tela.PONTE) abrirPonte();
            });
        });
    }

    private boolean enderecoDoSistema(Uri uri) {
        Pareamento p = pareamento;
        if (p == null) return false;
        String host = uri.getHost();
        if (host == null) return false;
        if ("http".equals(uri.getScheme()) && host.equals(p.ip) && uri.getPort() == p.porta) return true;
        if (p.origem == null) return false;
        Uri origem = Uri.parse(p.origem);
        return "https".equals(uri.getScheme()) && host.equalsIgnoreCase(origem.getHost());
    }

    String achadosEmJson() {
        JSONArray lista = new JSONArray();
        try {
            for (KoraPrinter p : descoberta.recentes(IDADE_NA_LISTA_MS)) {
                JSONObject item = new JSONObject();
                item.put("id", p.id);
                item.put("nome", p.nome == null ? JSONObject.NULL : p.nome);
                lista.put(item);
            }
        } catch (JSONException e) {
            return "[]";
        }
        return lista.toString();
    }

    String nomeDoEstabelecimento() {
        Pareamento p = pareamento;
        return p != null && p.nome != null ? p.nome : "";
    }

    // ---------- Pareamento (contrato, seção 2) ----------

    void parear(String id, String codigo) {
        final KoraPrinter alvo = descoberta.achado(id, IDADE_NA_LISTA_MS * 3);
        if (alvo == null) {
            responderPareamento(false, "Esse Kora Printer não está mais aparecendo na rede. Volte e escolha de novo.", null);
            return;
        }
        final String digitado = codigo == null ? "" : codigo.trim();
        if (!CODIGO.matcher(digitado).matches()) {
            responderPareamento(false, "Digite os 6 números do código.", null);
            return;
        }
        fundo.execute(() -> {
            String mensagem;
            try {
                JSONObject corpo = new JSONObject();
                corpo.put("codigo", digitado);
                corpo.put("aparelho", nomeDoAparelho());
                Rede.Resposta r = Rede.postarJson("http://" + alvo.ip + ":" + alvo.porta + "/parear",
                        corpo.toString(), redeWifi(), 8000);
                if (r.codigo == 200) {
                    JSONObject j = new JSONObject(r.corpo);
                    String token = j.optString("token", "");
                    if (token.isEmpty()) {
                        mensagem = "O Kora Printer respondeu sem a chave do celular. Gere um novo código e tente de novo.";
                    } else {
                        String idResposta = j.optString("id", "").toLowerCase(Locale.ROOT);
                        String nome = Descoberta.textoOuNulo(j, "nome");
                        Pareamento novo = new Pareamento(
                                token,
                                j.optString("aparelho", null),
                                ID_VALIDO.matcher(idResposta).matches() ? idResposta : alvo.id,
                                nome != null ? nome : alvo.nome,
                                Pareamento.limparOrigem(Descoberta.textoOuNulo(j, "origem")),
                                alvo.ip,
                                portaValida(j.optInt("porta", alvo.porta), alvo.porta));
                        principal.post(() -> concluirPareamento(novo));
                        return;
                    }
                } else if (r.codigo == 401) {
                    mensagem = mensagemDoCorpo(r.corpo, "Código errado ou vencido. Gere um novo no Kora Printer.");
                } else if (r.codigo == 429) {
                    mensagem = "Foram muitas tentativas erradas e esse código foi anulado. Gere um novo no Kora Printer.";
                } else {
                    mensagem = "O Kora Printer não aceitou agora (erro " + r.codigo + "). Tente de novo em instantes.";
                }
            } catch (IOException e) {
                mensagem = "Não deu para falar com o Kora Printer. Confira se o celular está no mesmo Wi-Fi do caixa e tente de novo.";
            } catch (JSONException e) {
                mensagem = "O Kora Printer respondeu de um jeito inesperado. Confira se ele está atualizado.";
            }
            responderPareamento(false, mensagem, null);
        });
    }

    private void concluirPareamento(Pareamento novo) {
        novo.salvar(this);
        pareamento = novo;
        responderPareamento(true, null, novo.nome);
        principal.postDelayed(() -> {
            if (pareamento == novo && tela == Tela.PROCURAR) escolherTela();
        }, 1200);
    }

    private void responderPareamento(boolean ok, String mensagem, String nome) {
        principal.post(() -> {
            if (web == null || !paginaLocal) return;
            JSONObject r = new JSONObject();
            try {
                r.put("ok", ok);
                r.put("mensagem", mensagem == null ? JSONObject.NULL : mensagem);
                r.put("nome", nome == null ? JSONObject.NULL : nome);
            } catch (JSONException e) {
                return;
            }
            web.evaluateJavascript("window.aoParear && window.aoParear(" + r + ")", null);
        });
    }

    private static String mensagemDoCorpo(String corpo, String padrao) {
        try {
            String erro = Descoberta.textoOuNulo(new JSONObject(corpo), "erro");
            return erro != null ? erro : padrao;
        } catch (JSONException e) {
            return padrao;
        }
    }

    private static int portaValida(int porta, int padrao) {
        return porta >= 1 && porta <= 65535 ? porta : padrao;
    }

    private static String nomeDoAparelho() {
        String modelo = Build.MODEL == null ? "" : Build.MODEL.trim();
        if (modelo.isEmpty()) modelo = "Celular Android";
        return modelo.length() > 60 ? modelo.substring(0, 60) : modelo;
    }

    // ---------- Desparear ----------

    void pedirTrocaDeEstabelecimento() {
        principal.post(() -> {
            Pareamento p = pareamento;
            if (p == null || isFinishing()) return;
            String nome = p.nome != null ? p.nome : "este estabelecimento";
            new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
                    .setTitle("Trocar de estabelecimento?")
                    .setMessage("Este celular deixa de abrir a tela do garçom de " + nome
                            + ". Para voltar, será preciso ligar de novo com o código do Kora Printer.")
                    .setPositiveButton("Trocar", (d, w) -> desparear())
                    .setNegativeButton("Cancelar", null)
                    .show();
        });
    }

    private void desparear() {
        Pareamento.apagar(this);
        pareamento = null;
        CookieManager.getInstance().removeAllCookies(null);
        WebStorage.getInstance().deleteAllData();
        if (web != null) web.clearCache(true);
        abrirProcurar();
    }

    // ---------- Botão voltar ----------

    @Override
    public boolean onKeyDown(int tecla, KeyEvent evento) {
        if (tecla == KeyEvent.KEYCODE_BACK) {
            if (evento.getRepeatCount() == 0) evento.startTracking();
            return true;
        }
        return super.onKeyDown(tecla, evento);
    }

    @Override
    public boolean onKeyLongPress(int tecla, KeyEvent evento) {
        if (tecla == KeyEvent.KEYCODE_BACK) {
            // Segurar o voltar: trocar de estabelecimento.
            pedirTrocaDeEstabelecimento();
            return true;
        }
        return super.onKeyLongPress(tecla, evento);
    }

    @Override
    public boolean onKeyUp(int tecla, KeyEvent evento) {
        if (tecla == KeyEvent.KEYCODE_BACK) {
            if (evento.isTracking() && !evento.isCanceled()) voltar();
            return true;
        }
        return super.onKeyUp(tecla, evento);
    }

    private void voltar() {
        if (web == null) {
            finish();
        } else if (paginaLocal) {
            // A página local decide se volta um passo (do código para a lista) ou se sai.
            web.evaluateJavascript("(window.koraVoltar ? window.koraVoltar() : false)", valor -> {
                if (!"true".equals(valor)) finish();
            });
        } else if (web.canGoBack()) {
            web.goBack();
        } else {
            finish();
        }
    }

    // ---------- Redes ----------

    @SuppressWarnings("deprecation")
    private Network redeWifi() {
        if (conectividade == null) return null;
        for (Network n : conectividade.getAllNetworks()) {
            NetworkCapabilities c = conectividade.getNetworkCapabilities(n);
            if (c != null && c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) return n;
        }
        return null;
    }

    @SuppressWarnings("deprecation")
    private Network redeComInternet() {
        if (conectividade == null) return null;
        Network ativa = conectividade.getActiveNetwork();
        if (temInternet(ativa)) return ativa;
        for (Network n : conectividade.getAllNetworks()) {
            if (temInternet(n)) return n;
        }
        return null;
    }

    private boolean temInternet(Network n) {
        if (n == null) return false;
        NetworkCapabilities c = conectividade.getNetworkCapabilities(n);
        return c != null
                && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }

    private void prenderNaRede(Network rede) {
        if (conectividade == null) return;
        try {
            conectividade.bindProcessToNetwork(rede);
        } catch (RuntimeException e) {
            // Sem permissão ou rede sumiu: segue pela rede padrão.
        }
    }

    // ---------- WebView ----------

    private final class Cliente extends WebViewClient {

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            paginaLocal = url != null && url.startsWith(PREFIXO_LOCAL);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (limparHistorico) {
                view.clearHistory();
                limparHistorico = false;
            }
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest pedido, WebResourceError erro) {
            if (!pedido.isForMainFrame()) return;
            String url = pedido.getUrl().toString();
            if (url.startsWith(PREFIXO_LOCAL)) return;
            principal.post(MainActivity.this::aoFalharCarregamento);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest pedido) {
            Uri uri = pedido.getUrl();
            String esquema = uri.getScheme();
            // Rodada 0.5 da revisão (P-04): dentro do app, só o Kora Printer
            // pareado e a origem do sistema. Qualquer outro endereço abre no
            // navegador do celular, onde fica claro que não é o sistema.
            if ("http".equals(esquema) || "https".equals(esquema)) {
                if (enderecoDoSistema(uri)) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (ActivityNotFoundException e) {
                    // Nenhum navegador: ignora.
                }
                return true;
            }
            if ("file".equals(esquema)) return !uri.toString().startsWith(PREFIXO_LOCAL);
            // Telefone, WhatsApp e afins abrem no app certo do celular.
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (ActivityNotFoundException e) {
                // Nenhum app abre esse link: ignora.
            }
            return true;
        }
    }
}
