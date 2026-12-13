package codes.kora.garcom;

import android.net.Network;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Locale;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Chamadas HTTP curtas. Recebem a rede por onde devem sair: com Wi-Fi sem internet,
 * o Android costuma mandar o tráfego pelos dados móveis, e aí a Ponte da rede local
 * não é alcançada. Por isso a Ponte é chamada pelo Wi-Fi e a origem pela rede com internet.
 */
final class Rede {

    private static final int LIMITE_CORPO = 64 * 1024;

    static final class Resposta {
        final int codigo;
        final String corpo;

        Resposta(int codigo, String corpo) {
            this.codigo = codigo;
            this.corpo = corpo;
        }
    }

    private Rede() {
    }

    static Resposta postarJson(String endereco, String json, Network rede, int tempoMs) throws IOException {
        HttpURLConnection c = abrir(endereco, rede, tempoMs);
        try {
            byte[] corpo = json.getBytes(StandardCharsets.UTF_8);
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            c.setFixedLengthStreamingMode(corpo.length);
            try (OutputStream saida = c.getOutputStream()) {
                saida.write(corpo);
            }
            int codigo = c.getResponseCode();
            InputStream entrada = codigo >= 400 ? c.getErrorStream() : c.getInputStream();
            return new Resposta(codigo, ler(entrada));
        } finally {
            c.disconnect();
        }
    }

    /** true quando o endereço responde qualquer coisa em HTTP (a internet chega lá). */
    static boolean responde(String endereco, Network rede, int tempoMs) {
        HttpURLConnection c = null;
        try {
            c = abrir(endereco, rede, tempoMs);
            c.setRequestMethod("GET");
            return c.getResponseCode() > 0;
        } catch (IOException e) {
            return false;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** GET {base}/saude da Ponte (contrato, seção 3). */
    static boolean ponteDeSaude(String base, Network rede, int tempoMs) {
        HttpURLConnection c = null;
        try {
            c = abrir(base + "/saude", rede, tempoMs);
            c.setRequestMethod("GET");
            if (c.getResponseCode() != 200) return false;
            return new JSONObject(ler(c.getInputStream())).optBoolean("ok", false);
        } catch (IOException | JSONException e) {
            return false;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /**
     * Rodada 0.5 da revisão (P-01): antes de trocar o endereço do Kora Printer
     * por causa de um anúncio na rede, confere que quem está lá conhece a
     * chave. Manda um desafio aleatório e compara a assinatura que volta
     * (HMAC-SHA256 da chave sobre "kora-prova:" + desafio + ":" + ip:porta). A
     * chave não viaja. O ip:porta é o que este celular chamou: um intruso que
     * repassa o desafio ao Kora Printer de verdade recebe uma prova com o
     * endereço de lá, e ela não confere. Com o id do aparelho, a chave é a
     * própria deste celular (P-02).
     */
    static boolean provaDaPonte(String ip, int porta, String token, String aparelho, Network rede, int tempoMs) {
        String base = "http://" + ip + ":" + porta;
        HttpURLConnection c = null;
        try {
            byte[] aleatorio = new byte[16];
            new SecureRandom().nextBytes(aleatorio);
            String desafio = hex(aleatorio);
            // P-02: com chave própria, o Kora Printer assina com a chave deste
            // celular; sem o id (pareado antes da 1.7.0), com a chave da casa.
            String doAparelho = aparelho != null ? "&aparelho=" + aparelho : "";
            c = abrir(base + "/saude?desafio=" + desafio + doAparelho, rede, tempoMs);
            c.setRequestMethod("GET");
            if (c.getResponseCode() != 200) return false;
            String prova = new JSONObject(ler(c.getInputStream())).optString("prova", "");
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(token.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            String esperada = hex(mac.doFinal(("kora-prova:" + desafio + ":" + ip + ":" + porta).getBytes(StandardCharsets.UTF_8)));
            return MessageDigest.isEqual(esperada.getBytes(StandardCharsets.UTF_8), prova.getBytes(StandardCharsets.UTF_8));
        } catch (IOException | JSONException | GeneralSecurityException e) {
            return false;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private static String hex(byte[] bytes) {
        StringBuilder s = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) s.append(String.format(Locale.ROOT, "%02x", b));
        return s.toString();
    }

    private static HttpURLConnection abrir(String endereco, Network rede, int tempoMs) throws IOException {
        URL url = new URL(endereco);
        HttpURLConnection c = (HttpURLConnection) (rede != null ? rede.openConnection(url) : url.openConnection());
        c.setConnectTimeout(tempoMs);
        c.setReadTimeout(tempoMs);
        c.setUseCaches(false);
        return c;
    }

    private static String ler(InputStream entrada) throws IOException {
        if (entrada == null) return "";
        try (InputStream in = entrada) {
            ByteArrayOutputStream saida = new ByteArrayOutputStream();
            byte[] buffer = new byte[4096];
            int lidos;
            while ((lidos = in.read(buffer)) != -1) {
                saida.write(buffer, 0, lidos);
                if (saida.size() > LIMITE_CORPO) break;
            }
            return new String(saida.toByteArray(), StandardCharsets.UTF_8);
        }
    }
}
