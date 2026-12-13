package codes.kora.garcom;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;

import java.io.UnsupportedEncodingException;
import java.net.URLEncoder;

/**
 * O pareamento guardado no celular (contrato, seção 2): token, id, nome, origem e
 * o último IP visto. O token só sai daqui para montar o endereço do Palm da Ponte
 * e nunca vai para log.
 */
final class Pareamento {

    private static final String ARQUIVO = "pareamento";

    final String token;
    /** P-02: id deste celular no Kora Printer (ap-xxxxxxxx), ou null se pareou antes da 1.7.0. */
    final String aparelho;
    final String id;
    final String nome;
    /** Endereço do sistema online, sem barra no fim, ou null. */
    final String origem;
    volatile String ip;
    volatile int porta;

    Pareamento(String token, String aparelho, String id, String nome, String origem, String ip, int porta) {
        this.token = token;
        this.aparelho = aparelhoValido(aparelho);
        this.id = id;
        this.nome = nome;
        this.origem = origem;
        this.ip = ip;
        this.porta = porta;
    }

    static Pareamento carregar(Context contexto) {
        SharedPreferences p = preferencias(contexto);
        String token = p.getString("token", null);
        String id = p.getString("id", null);
        if (token == null || token.isEmpty() || id == null || id.isEmpty()) return null;
        return new Pareamento(token, p.getString("aparelho", null), id, p.getString("nome", null), limparOrigem(p.getString("origem", null)),
                p.getString("ip", null), p.getInt("porta", 8123));
    }

    void salvar(Context contexto) {
        preferencias(contexto).edit()
                .putString("token", token)
                .putString("aparelho", aparelho)
                .putString("id", id)
                .putString("nome", nome)
                .putString("origem", origem)
                .putString("ip", ip)
                .putInt("porta", porta)
                .apply();
    }

    static void apagar(Context contexto) {
        preferencias(contexto).edit().clear().apply();
    }

    String baseDaPonte() {
        return "http://" + ip + ":" + porta;
    }

    String palmDaPonte() {
        return baseDaPonte() + "/palm?t=" + codificar(token);
    }

    String palmOnline() {
        return origem + "/palm";
    }

    /** Só "ap-" seguido de 8 dígitos hexadecimais: o id vai para o endereço da prova. */
    static String aparelhoValido(String aparelho) {
        return aparelho != null && aparelho.matches("^ap-[0-9a-f]{8}$") ? aparelho : null;
    }

    /** Aceita só http ou https e tira a barra do fim. Qualquer outra coisa vira null. */
    static String limparOrigem(String origem) {
        if (origem == null) return null;
        String o = origem.trim();
        // Rodada 0.5 da revisão (P-04): um Kora Printer falso podia mandar o app
        // abrir qualquer site como se fosse o sistema. A origem só vale em https,
        // no domínio do sistema, e só com esquema, domínio e porta: endereço com
        // usuário, caminho, parâmetro ou fragmento é recusado. O domínio é lido
        // pelo mesmo leitor que o WebView usa, nunca cortando o texto à mão.
        if (o.indexOf('\\') >= 0) return null;
        while (o.endsWith("/")) o = o.substring(0, o.length() - 1);
        Uri uri = Uri.parse(o);
        String host = uri.getHost();
        if (!"https".equals(uri.getScheme()) || host == null) return null;
        if (uri.getUserInfo() != null || uri.getQuery() != null || uri.getFragment() != null) return null;
        String caminho = uri.getPath();
        if (caminho != null && !caminho.isEmpty()) return null;
        host = host.toLowerCase(java.util.Locale.ROOT);
        if (!host.equals("kora.codes") && !host.endsWith(".kora.codes")) return null;
        return "https://" + host + (uri.getPort() > 0 ? ":" + uri.getPort() : "");
    }

    private static String codificar(String valor) {
        try {
            return URLEncoder.encode(valor, "UTF-8");
        } catch (UnsupportedEncodingException e) {
            return valor;
        }
    }

    private static SharedPreferences preferencias(Context contexto) {
        return contexto.getApplicationContext().getSharedPreferences(ARQUIVO, Context.MODE_PRIVATE);
    }
}
