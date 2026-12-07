# Decisões, alertas do Dependabot

- **T1, versões do molde:** alinhadas ao sistema principal (vite 8, vitest 4.1.12, @vitest/ui 4.1.12, plugin-react 5, react-router-dom 7), que é uma combinação já provada e sem alerta. O react-router 6 não tem versão corrigida; os alertas só fecham na 7.18.3 em diante.
- **T1, lockfile do molde:** o npm 10 quebra com erro interno ("edgesOut") ao resolver o vitest 4 sem lockfile; o npm 11 resolve. Versionei o package-lock.json do molde, gerado com o npm 11. Com ele, o `npm ci` do npm 10 instala normalmente (conferido), e o bootstrap copia o lock junto.
- **T1, testes do molde já estavam vermelhos antes da atualização:** com as versões antigas e com as novas, o resultado é o mesmo, 2 testes de `reaisParaCentavos` falhando e o teste de tela sem `jsdom` e `@testing-library` no package.json. Não consertei, porque é fora do escopo dos alertas. O build passa nas duas versões.
