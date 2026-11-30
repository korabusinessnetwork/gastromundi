package codes.kora.garcom;

/** Um Kora Printer ouvido na rede pelo anúncio UDP (contrato, seção 1). */
final class KoraPrinter {
    final String id;
    /** Nome do estabelecimento vinculado, ou null se ainda não tem vínculo. */
    final String nome;
    final String ip;
    final int porta;
    /** Quando o anúncio chegou, em SystemClock.elapsedRealtime(). */
    final long vistoEm;

    KoraPrinter(String id, String nome, String ip, int porta, long vistoEm) {
        this.id = id;
        this.nome = nome;
        this.ip = ip;
        this.porta = porta;
        this.vistoEm = vistoEm;
    }
}
