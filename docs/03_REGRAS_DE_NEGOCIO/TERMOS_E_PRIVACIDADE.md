# Termos de uso e política de privacidade

## Objetivo

Dizer onde moram os textos legais do Kora PDV, de onde saiu cada afirmação deles
e o que ainda falta para valerem. Os textos precisam da leitura de um advogado
antes de valer.

## Onde está

| O quê | Onde |
|-------|------|
| Textos, dados da empresa, versão e data | `src/features/apex/regras/documentosLegais.js` |
| Página dos dois documentos | `src/pages/apex/ApexDocumentoLegal.jsx` (`/termos` e `/privacidade`, só no site da Kora) |
| Links | rodapé do site, cadastro (`/comecar`, etapa da conta) e pedido de conta (`/criar-conta`, só a privacidade) |

Enquanto algum campo de `DADOS_DA_KORA` estiver vazio, a página mostra o campo
destacado ("[preencher: ...]") e um aviso de que o texto está em revisão e ainda
não vale.

## Campos que só o dono sabe

`razaoSocial`, `cnpj`, `endereco` (sede), `emailContato` (atendimento),
`encarregado` (nome do encarregado de dados, pode ser o próprio dono),
`emailPrivacidade` (e-mail do encarregado) e `foro` (cidade e estado).

## Escolhas feitas no texto, que o dono pode mudar

- Dados guardados por 90 dias depois do fim do contrato (`DIAS_DE_GUARDA_APOS_O_FIM`).
- Contatos do site que não viraram contrato guardados por até 1 ano.
- Mudança de preço e de termos avisada com 30 dias.
- Responsabilidade da Kora limitada ao que o cliente pagou nos 12 meses anteriores.

## De onde saiu cada afirmação (levantamento de 21/12/2026)

- Cadastro e cobrança: `cadastros_self_service`, `leads`, `solicitacoes_conta`,
  `assinatura_clientes`, `supabase/functions/_shared/pagamento.ts` (Asaas) e
  `ASSINATURA.md` (carência de 3 dias, bloqueio, devolução em 7 dias úteis).
- Clientes do balcão: `clientes` (nome, telefone, documento, nascimento,
  endereço, observações, anonimização) e `CLIENTES.md` (CPF oculto).
- Delivery: `delivery_pedidos` (dados de entrega, ponto no mapa,
  `dispositivo_hash`) e `kora.delivery.entrega` no aparelho
  (`deliveryDispositivo.js`).
- Equipe: `users`, `operator_logs`, `login_tentativas`.
- Fiscal: `tenant_fiscal_config`, `tenant_certificado_fiscal` (cofre),
  `nfce_emitidas`, BrasilAPI (decisão 045).
- Fornecedores: Supabase (banco em São Paulo), Vercel, Asaas, Sentry com
  `scrubLGPD` (`src/lib/observabilidade.js`), Anthropic (Jarvas), Google Gemini
  (`ler-cardapio-ia`), ViaCEP e Nominatim (`enderecos.js`), Google Fonts.
- Jarvas: contagem de uso sem o texto das perguntas, registro de 90 dias (1 ano
  para quem viu CPF), contexto sem nome de quem fechou o caixa.

## O que o texto promete e o sistema ainda não faz

- Registros de acesso por 6 meses (Marco Civil, art. 15): o plano grátis do
  Supabase guarda os registros por pouco tempo.
- Apagar tudo depois do fim do contrato: a exclusão é manual e deixa no cofre o
  certificado, a senha dele e o CSC (achado C48 da varredura de 17/12).
- Aceite gravado: a tabela `tenants` tem `termos_aceitos_em` e `termos_versao`,
  mas nada grava o aceite de verdade (o valor é o padrão da coluna).
- Cópia dos arquivos das notas fiscais: não há botão para baixar o XML; a cópia
  sai a pedido.
