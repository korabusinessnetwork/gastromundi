# Contratos entre as frentes (T01)

Fixados pelo maestro antes de despachar. Uma frente que precise mudar um contrato
pede no relatório; não muda sozinha.

## 1. Anúncio na rede (beacon UDP), Kora Printer para o celular

- O Kora Printer (Ponte de dentro) manda, a cada 2 segundos, um datagrama UDP
  para o broadcast `255.255.255.255`, porta **8125**.
- Conteúdo: JSON em UTF-8, uma linha:
  ```json
  {"app":"kora-printer","v":1,"id":"a1b2c3d4e5f6","nome":"Casa Coffee Colab","porta":8123}
  ```
  - `id`: identificador público e fixo desta instalação, 12 caracteres hexadecimais,
    sorteado na primeira vez e guardado em `config.idPublico`. **Não é derivado do
    token** e não permite acesso a nada.
  - `nome`: nome do estabelecimento vinculado, ou `null` se ainda não tem vínculo.
  - `porta`: porta HTTP da Ponte.
- O IP vem do próprio pacote (endereço de origem do datagrama). O celular nunca
  recebe o token pelo anúncio.

## 2. Pareamento do celular (uma vez)

- No Kora Printer, o dono toca em **Ligar celular do garçom**. A janela pede à Ponte
  `POST /pareamento/codigo` (só do próprio PC) e mostra um código de **6 dígitos**,
  válido por **5 minutos**, junto com o nome do estabelecimento.
- No celular, o app lista os Kora Printer achados pelo anúncio, o garçom escolhe e
  digita o código. O app chama, pela rede local:
  ```
  POST http://<ip>:8123/parear
  {"codigo":"123456","aparelho":"Moto G (13)"}
  ```
  - 200: `{"token":"...","id":"a1b2c3d4e5f6","nome":"Casa Coffee Colab","origem":"https://casacoffeecolab.kora.codes","porta":8123}`
    (`origem` é o endereço do sistema, `config.origemPermitida`; pode vir `null`)
  - 401: `{"erro":"Código errado ou vencido. Gere um novo no Kora Printer."}`
  - 429: depois de 5 erros seguidos o código é anulado; é preciso gerar outro.
- Depois do pareamento o app guarda `token`, `id`, `nome`, `origem` e o último IP.

## 3. Como o app escolhe a tela

- **Com internet:** abre `${origem}/palm` (o Palm do sistema, online).
- **Sem internet** (erro de rede ao carregar a origem): abre
  `http://<ip>:8123/palm?t=<token>` (o Palm da Ponte). O `<ip>` é o do último anúncio
  com o mesmo `id`; se o IP mudou, o próximo anúncio corrige sozinho.
- Saúde da Ponte: `GET http://<ip>:8123/saude` responde `{"ok":true,"nome":"KORA Ponte",...}`.

## 4. Impressão: o sistema manda o pedido, o Kora Printer decide

### 4a. Comanda de produção (cozinha, bar...)
```
POST http://localhost:8123/documento        (só do PC do caixa, como /imprimir)
{"id":"<chave idempotente, 8+ caracteres>","tipo":"comanda","pedido":{ ...o order que o sistema já monta hoje em enviarViaProducao... }}
```
- O Kora Printer separa os itens pelas **áreas da configuração dele** (cada área:
  nome, impressora, categorias e produtos), monta o papel com o **layout dele** e
  enfileira um trabalho por área, com id `${id}|${area}` (mesmo id de novo não
  imprime duas vezes).
- 202: `{"ok":true,"trabalhos":[{"area":"cozinha","id":"..."}]}`
- 409: `{"erro":"O Kora Printer ainda não foi configurado. Abra o Kora Printer e escolha as impressoras."}`

### 4b. Outros papéis (cupom, pré-nota, comprovante, fechamento)
- Continuam saindo por `POST /imprimir` com as linhas prontas, mas o destino pode ser
  uma **área do Kora Printer** em vez de uma impressora:
  ```json
  {"destino":{"tipo":"area","area":"caixa"}, "linhas":[...]}
  ```
  O Kora Printer troca a área pela impressora configurada nela.

### 4c. Configuração (só do PC do caixa)
- `GET /config-impressao`: a configuração atual, ou `{"configurado":false}`.
- `POST /config-impressao`: grava (pela janela do Kora Printer).
- `POST /config-impressao/importar`: o sistema entrega, uma vez, a configuração que
  hoje está no banco (pontos, roteamento por categoria, layout, largura). Só grava se
  o Kora Printer ainda não tiver configuração própria.
