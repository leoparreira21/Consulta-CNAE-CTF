# Consulta CNAE

Site e API JSON para as 1.331 subclasses da CNAE-Subclasses 2.3. O site pesquisa por código, nome e descritores, e mostra as inclusões, exclusões, observações e hierarquia para cada subclasse.

## Rodar localmente

Execute npm run dev e abra http://localhost:3000. O código usa Node.js 22 ou superior para desenvolvimento. A publicação usa o Worker ES module produzido por npm run build em dist/server/index.js.

| Rota GET | Conteúdo |
| --- | --- |
| /api/v1/cnae/8122200 | Subclasse, descritores e notas explicativas |
| /api/v1/cnae?q=dedetizacao | Pesquisa paginada por código, nome ou descritor |
| /api/v1/meta | Versão, data do snapshot, fontes e total de subclasses |
| /#api | Documentação navegável |

## Atualizar os dados

Instale openpyxl e execute python scripts/refresh.py. O script usa a planilha de estrutura CNAE-Subclasses 2.3 do CONCLA para determinar os códigos e a hierarquia e junta os descritores e notas da API CNAE do IBGE pelo código da subclasse. O arquivo data/snapshot.json é gerado com substituição atômica. Recompile e publique com a versão atualizada quando necessário.

- [Estrutura detalhada no CONCLA](https://concla.ibge.gov.br/classificacoes/download-concla.html)
- [API CNAE do IBGE](https://servicodados.ibge.gov.br/api/docs/CNAE?versao=2)

## BigQuery

A tabela basedosdados.br_bd_diretorios_brasil.cnae_2 já contém toda a hierarquia. Filtre indicador_cnae_2_3 = 1 e mantenha subclasse como STRING de sete dígitos. A tabela subatividade_ibge tem outro identificador e não oferece uma chave direta para descritores CNAE.

Se for necessário cruzar um cadastro ou disponibilizar a consulta também no BigQuery, importe os dados oficiais em uma tabela por versão e subclasse. Use ARRAY<STRING> para descritores e um STRUCT de arrays para notas. Use LEFT JOIN por subclasse e versão para manter os códigos do diretório mesmo quando o enriquecimento estiver pendente. Para analisar um cadastro, use o campo CNAE normalizado como chave para cnae_2 e trate os CNAEs secundários em uma lista separada ou com UNNEST, conforme o formato de origem.

## Fichas técnicas do Ibama

A consulta independente fica em `/ftes`. A API expõe `GET /api/v1/ftes` (q, categoria, pessoa=pf ou pj, pagina e limite), `GET /api/v1/ftes/{codigo}` e `GET /api/v1/cnae/{subclasse}/ftes`. O índice preserva a versão indicada na entrada, a data do documento, a disponibilização no portal, o texto das seções e os códigos como strings. Cada referência guarda o nível indicado e o trecho de origem. O histórico do repositório preserva os índices publicados.

Para atualizar, instale beautifulsoup4 e requests e execute `python scripts/import_ftes.py`. Confira `data/fte-pendencias.json` e os campos pendentes das fichas antes do build. O processo percorre a paginação e confere o código e a versão no documento principal. Uma execução que perca fichas do índice anterior é interrompida antes da substituição. A atualização entra em produção com a publicação do Worker.

Execute `npm run test:fte` para verificar a leitura de PF/PJ (inclusive os marcadores de nota no rótulo), os campos pendentes e a prioridade do código exato. A ficha 18-1 v1.5 foi corrigida conforme o [índice oficial do Ibama](https://www.gov.br/ibama/pt-br/servicos/cadastros/ctf/ctf-app/ftes/lista-de-todas-as-ftes/ftes-categoria-18-transporte-terminais-depositos-e-comercio-18-1-transporte-de-cargas-perigosas) e a nota (1) do SEI.

A conferência da hierarquia usou a consulta abaixo. Os 1.331 caminhos (subclasse, classe, grupo, divisão e seção) coincidiram com o snapshot após remover a pontuação de apresentação.

```sql
SELECT subclasse, classe, grupo, divisao, secao
FROM `basedosdados.br_bd_diretorios_brasil.cnae_2`
WHERE indicador_cnae_2_3 = 1
ORDER BY subclasse
```
O snapshot existente possui ainda 9900-8/00, ausente no resultado filtrado do diretório.
