# Relatório final: Onda 6, o que faltou da revisão de segurança de dezembro

## Resumo
A seção 3 do plano (`docs/09_BACKLOG/revisao_2026-12/PLANO_DO_QUE_FALTOU.md`) está feita e testada:
senha mínima única de 8 caracteres, banco de testes idêntico à produção, conferência dos dados das
migrations manuais (achou 16 vendas antigas fora dos relatórios), aviso do vigia por e-mail e limite
de pedidos por aparelho e por origem na vitrine. Com a autorização do dono, tudo foi aplicado em produção
em 2026-12-16 e o PR #257 mesclado (detalhe na seção A de PENDENCIAS-DO-MATHEUS.md).

## Como rodar
```
npm test && npm run cenarios-banco
```

## O que está pronto
- Senha mínima de 8 em todas as portas, com guarda contra o servidor (testes de tela e de regra).
- Banco montado do repositório igual à produção: 448 objetos de cada lado, zero diferença
  (`comparar-catalogo.mjs`, produção lida só em leitura).
- Conferência dos dados manuais, relatório em `docs/09_BACKLOG/revisao_2026-12/CONFERENCIA_DOS_DADOS_MANUAIS.md`;
  correção 20270125 com cenário e ensaio em leitura na produção (16 vendas, R$ 1.272,70, totais batendo).
- Vigia avisa o Sentry em divergência nova (20270126, cenário 80).
- Limite por aparelho e por origem na vitrine, sem guardar o endereço de rede (20270127, cenário 90).

## O que está mockado ou local
| Parte | Contorno | Pendência |
|---|---|---|
| Aviso do vigia | Sem o DSN no Vault, não avisa e a conferência segue | B4 e A3 |
| Origem de rede no delivery | Sem o cabeçalho de origem, o freio de origem não age | A4 e D3 |
| `pg_net` no banco de testes | Imitação que anota as chamadas | nenhuma |

## Suas pendências (em ordem)
1. A1 a A7, autorizar em produção (eu aplico pelo token), alguns minutos.
2. C1, backup do banco, decisão de custo, antes do primeiro cliente pagante.
3. B1 a B6, painel, cerca de uma hora no total.
4. D1 a D3, aparelhos.
(lista completa em `PENDENCIAS-DO-MATHEUS.md`)

## Decisões principais
- 6.1: mínimo de 8 só por tamanho; mistura de letras e números continua só no cadastro pelo site.
- 6.2: regras de plano fora do repositório (20270124), pela decisão 050.
- 6.5: aviso pelo Sentry via `pg_net`, só de divergência nova.
- 6.6: 5 pedidos por aparelho e 10 por origem em 10 minutos, folgados para não barrar cliente.
(lista completa em `DECISOES.md`)

## Bloqueios
- Nenhuma tarefa ficou bloqueada.
- `deno check` das funções inteiras não roda nesta sessão (a rede bloqueia `esm.sh`); o arquivo
  compartilhado que mudou passou.

## Verificação final
- Instalação limpa: `npm ci` não roda nesta sessão porque a rede bloqueia `cdn.sheetjs.com`, de onde
  vem o pacote de planilha; as dependências foram instaladas com a versão do mesmo pacote do registro
  do npm, sem mudar `package.json` nem o lockfile. No CI do GitHub a instalação limpa roda normal.
- Build: ok.
- Testes: 6063 de 6063 (430 arquivos); lint limpo; banco de testes 135 de 135.
- Fluxo principal no navegador (`npm run fluxos`): 5 de 13 passam, 8 falham, **as mesmas 8 na main de
  antes desta onda**. O roteiro usa um Supabase falso parado em novembro, e as Ondas 1 a 5 trocaram as
  gravações de venda, caixa e Console por funções novas no banco. Não é efeito desta onda.

## Próximos passos sugeridos
- Atualizar o roteiro de fluxos críticos (`scripts/fluxos-criticos.mjs` e o Supabase falso) para as
  gravações de dezembro, para ele voltar a provar o caminho de quem usa o sistema.
- Depois de A4, conferir num pedido real que a origem de rede chega ao banco (D3).
