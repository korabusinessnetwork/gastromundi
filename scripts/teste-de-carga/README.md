# Teste de carga do tempo real

Simula estabelecimentos em horário de pico e mede se as comandas chegam a tempo
nos outros aparelhos. Serve para escolher o tamanho do servidor do banco com
número medido, como pede o plano de capacidade
(`docs/01_ARQUITETURA/capacidade-e-custos.md`).

**Nunca rode no projeto de produção.** O teste grava e apaga comandas de verdade.
Ele recusa rodar sem a confirmação e recusa a URL de produção que estiver no
`.env.local`, `.env.production` ou `.env` da pasta de onde for chamado.

## O que precisa antes

1. Um projeto Supabase de teste, com as migrations aplicadas.
2. Estabelecimentos de teste nesse projeto, cada um com uma conta de dono ou
   gerente. Para simular 200 clientes, crie 200 (pelo Console do projeto de teste).
3. Um arquivo `contas.json` **fora do repositório**, com uma conta por
   estabelecimento:

   ```json
   [
     { "email": "admin@teste1.local", "senha": "..." },
     { "email": "admin@teste2.local", "senha": "..." }
   ]
   ```

## Como rodar

Da raiz do repositório:

```bash
CARGA_SUPABASE_URL=https://<projeto-de-teste>.supabase.co \
CARGA_SUPABASE_ANON_KEY=<chave anon do projeto de teste> \
CARGA_CONTAS=/caminho/fora/do/repo/contas.json \
CARGA_CONFIRMO_PROJETO_DE_TESTE=1 \
node scripts/teste-de-carga/teste-de-carga.mjs
```

Opções, todas por variável:

| Variável | Padrão | O que é |
|---|---|---|
| `CARGA_APARELHOS` | 5 | aparelhos por estabelecimento (um lança, os outros ouvem) |
| `CARGA_MINUTOS` | 5 | duração do teste |
| `CARGA_PEDIDOS_POR_MINUTO` | 2 | comandas lançadas por minuto em cada estabelecimento |
| `CARGA_BROADCAST` | desligado | `1` mede o modo novo (Broadcast privado); exige a migration `20261231_tempo_real_broadcast.sql` |

## No estabelecimento real (produção)

Para medir o tempo real num estabelecimento de verdade, como o GastroMundi, use
`CARGA_CONFIRMO_PRODUCAO=1` no lugar de `CARGA_CONFIRMO_PROJETO_DE_TESTE=1`, com uma
conta só no arquivo de contas (dono ou gerente do estabelecimento) e a URL e a chave anon
do projeto de produção. Nesse modo o teste:

- aceita um estabelecimento só, dura no máximo 5 minutos e abre no máximo 5 aparelhos;
- lança comandas sem itens, chamadas TESTE, que a cozinha não mostra; a lista de comandas
  do caixa pode mostrar a comanda TESTE enquanto o teste roda;
- apaga todas as comandas do teste no fim.

Rode fora do horário de atendimento. Com um estabelecimento só, o resultado mostra o tempo
de entrega do tempo real hoje, não a capacidade para 200 clientes.

## Como ler o resultado

- **Entregas perdidas** acima de 0,5%: o tempo real não está aguentando.
- **Tempo até chegar, 95%** acima de 2 segundos: a cozinha já sente o atraso.
- Durante o teste, acompanhe no painel do Supabase (Relatórios, Banco de dados) o
  uso de processador e de memória. Acima de 70% de processador, suba um tamanho
  de servidor e rode de novo.

Rode duas vezes, uma no modo antigo e outra com `CARGA_BROADCAST=1`, para medir a
diferença antes de ligar o Broadcast em produção.

O plano grátis do Supabase limita conexões ao vivo a 200 e o Pro a 500 com o teto
de gastos ligado. Para simular 200 estabelecimentos com 5 aparelhos (1000 conexões),
o projeto de teste precisa estar no Pro com o teto de gastos desligado, ou rode com
menos estabelecimentos e extrapole.
