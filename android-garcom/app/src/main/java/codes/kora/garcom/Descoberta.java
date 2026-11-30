package codes.kora.garcom;

import android.content.Context;
import android.net.wifi.WifiManager;
import android.os.SystemClock;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Escuta o anúncio do Kora Printer na porta UDP 8125 (contrato, seção 1).
 * Enquanto escuta, segura um MulticastLock: sem ele vários aparelhos descartam
 * pacotes de broadcast com a tela ligada para poupar bateria.
 */
final class Descoberta {

    interface Ouvinte {
        /** Chamado na linha de escuta, não na principal. */
        void aoOuvir(KoraPrinter printer);
    }

    static final int PORTA_ANUNCIO = 8125;
    private static final Pattern ID_VALIDO = Pattern.compile("^[0-9a-f]{12}$");

    private final Context app;
    private final Ouvinte ouvinte;
    private final Map<String, KoraPrinter> achados = new HashMap<>();
    private Escuta atual;
    private WifiManager.MulticastLock trava;

    Descoberta(Context contexto, Ouvinte ouvinte) {
        this.app = contexto.getApplicationContext();
        this.ouvinte = ouvinte;
    }

    synchronized void iniciar() {
        if (atual != null) return;
        WifiManager wifi = (WifiManager) app.getSystemService(Context.WIFI_SERVICE);
        if (wifi != null) {
            trava = wifi.createMulticastLock("kora-garcom-descoberta");
            trava.setReferenceCounted(false);
            trava.acquire();
        }
        atual = new Escuta();
        Thread linha = new Thread(atual, "kora-descoberta");
        linha.setDaemon(true);
        linha.start();
    }

    synchronized void parar() {
        if (atual != null) {
            atual.encerrar();
            atual = null;
        }
        if (trava != null && trava.isHeld()) trava.release();
        trava = null;
    }

    /** Os Kora Printer ouvidos nos últimos {@code idadeMaximaMs}, em ordem de nome. */
    synchronized List<KoraPrinter> recentes(long idadeMaximaMs) {
        long agora = SystemClock.elapsedRealtime();
        List<KoraPrinter> lista = new ArrayList<>();
        for (KoraPrinter p : achados.values()) {
            if (agora - p.vistoEm <= idadeMaximaMs) lista.add(p);
        }
        Collections.sort(lista, (a, b) -> chaveDeOrdem(a).compareTo(chaveDeOrdem(b)));
        return lista;
    }

    synchronized KoraPrinter achado(String id, long idadeMaximaMs) {
        if (id == null) return null;
        KoraPrinter p = achados.get(id);
        if (p == null || SystemClock.elapsedRealtime() - p.vistoEm > idadeMaximaMs) return null;
        return p;
    }

    private static String chaveDeOrdem(KoraPrinter p) {
        return (p.nome == null ? "￿" : p.nome.toLowerCase(Locale.ROOT)) + p.id;
    }

    private synchronized void guardar(KoraPrinter p) {
        achados.put(p.id, p);
    }

    /** Lê um datagrama; devolve null quando não é um anúncio válido do Kora Printer. */
    static KoraPrinter ler(byte[] dados, int inicio, int tamanho, InetAddress origem, long agora) {
        if (!(origem instanceof Inet4Address)) return null;
        try {
            JSONObject j = new JSONObject(new String(dados, inicio, tamanho, StandardCharsets.UTF_8));
            if (!"kora-printer".equals(j.optString("app"))) return null;
            if (j.optInt("v", 0) < 1) return null;
            String id = j.optString("id", "").toLowerCase(Locale.ROOT);
            if (!ID_VALIDO.matcher(id).matches()) return null;
            int porta = j.optInt("porta", 8123);
            if (porta < 1 || porta > 65535) return null;
            return new KoraPrinter(id, textoOuNulo(j, "nome"), origem.getHostAddress(), porta, agora);
        } catch (JSONException e) {
            return null;
        }
    }

    static String textoOuNulo(JSONObject j, String chave) {
        if (!j.has(chave) || j.isNull(chave)) return null;
        String s = j.optString(chave, "").trim();
        return s.isEmpty() ? null : s;
    }

    /** Uma rodada de escuta. Parar encerra esta rodada; iniciar de novo cria outra. */
    private final class Escuta implements Runnable {
        private volatile boolean ativa = true;
        private DatagramSocket socket;

        void encerrar() {
            ativa = false;
            DatagramSocket s;
            synchronized (this) {
                s = socket;
            }
            if (s != null) s.close();
        }

        @Override
        public void run() {
            byte[] buffer = new byte[2048];
            while (ativa) {
                DatagramSocket s = null;
                try {
                    s = new DatagramSocket(null);
                    s.setReuseAddress(true);
                    s.setBroadcast(true);
                    s.bind(new InetSocketAddress(PORTA_ANUNCIO));
                    synchronized (this) {
                        if (!ativa) return;
                        socket = s;
                    }
                    while (ativa) {
                        DatagramPacket pacote = new DatagramPacket(buffer, buffer.length);
                        s.receive(pacote);
                        KoraPrinter p = ler(pacote.getData(), pacote.getOffset(), pacote.getLength(),
                                pacote.getAddress(), SystemClock.elapsedRealtime());
                        if (p != null && ativa) {
                            guardar(p);
                            ouvinte.aoOuvir(p);
                        }
                    }
                } catch (IOException e) {
                    // Socket fechado ao parar, ou porta ocupada por um instante: tenta de novo.
                    if (ativa) SystemClock.sleep(2000);
                } finally {
                    if (s != null) s.close();
                    synchronized (this) {
                        if (socket == s) socket = null;
                    }
                }
            }
        }
    }
}
