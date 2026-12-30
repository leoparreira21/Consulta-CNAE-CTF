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

A consulta independente fica em `/ftes`. A API expõe `GET /api/v1/ftes` (q, categoria, pessoa=pf ou pj, historico=1, pagina e limite), `GET /api/v1/ftes/{codigo}`, `GET /api/v1/ftes/transicoes`, `GET /api/v1/ftes/pendencias` e `GET /api/v1/cnae/{subclasse}/ftes`. O índice preserva a versão indicada na entrada, a data do documento, a disponibilização no portal, a nota de versionamento, o texto das seções e os códigos como strings. Cada referência guarda o nível indicado e o trecho de origem. Declarações complementares da seção “Outras atividades” são pesquisáveis, mas não são inclusões na própria FTE e não entram nas sugestões CNAE.

### Atualização de 28/12/2026

Com a vigência do Anexo I da IN Ibama 13/2021 na redação da IN 23/2025 (retificada), o [comunicado oficial do Ibama de 28/12/2026](https://www.gov.br/ibama/pt-br/assuntos/notas/2026/normativa-do-ibama-atualiza-relacao-de-atividades-sujeitas-a-inscricao-no-cadastro-tecnico-federal) confirma 27 incorporações, 4 revogações sem incorporação e 12 códigos novos (21-80 a 21-91). Foram conferidas todas as 209 entradas do índice oficial em 29/12. O [ato oficial com retificação](https://www.gov.br/ibama/pt-br/servicos/cadastros/ctf/ctf-app/ctf-app/20260129_Retificacao_e_IN_23_2025.pdf) contém 175 atividades no Anexo I, págs. 6–11 do PDF.

- 100 FTEs existentes atualizadas; 12 inéditas e 18-83 recuperada, totalizando **173 fichas confirmadas** e 2 atividades vigentes sem FTE confirmada (21-32 e 21-79: a versão na página do Ibama diverge do documento SEI). O catálogo lista essas duas com o Anexo I oficial, sem usar textos não verificados. 60 fichas conferidas mantiveram a versão anterior.
- `data/fte-anexo-i.json` transcreve os códigos, títulos, PF/PJ e página do PDF oficial. O filtro de pessoa consulta esse Anexo I; a resposta literal da FTE e suas notas continuam separadas. A FTE 20-23 ainda informa PF Sim, mas o Anexo I informa Não; 11-1 e 11-2 não têm a resposta PF na linha do SEI, embora o Anexo I informe Não. As divergências/ausências aparecem como avisos e os campos `anexo_i`, `divergencias_pessoa` na API. A descrição da atividade vigente é a do Anexo I; o texto e título do SEI permanecem em `ftes.json`, inclusive a diferença de “nociva” em 21-59.
- `data/fte-transicoes.json` registra a data, fonte, norma, checksum do PDF e destinos da incorporação. `data/fte-historico.json` conserva 31 códigos extintos e 100 versões anteriores (links SEI, versão e data); o texto integral anterior permanece no snapshot Git referenciado. A busca padrão, relações e sugestões CNAE excluem extintos. Uma busca por código extinto apresenta o registro histórico e, quando houver, o sucessor vigente; também é possível marcar “Incluir códigos extintos”.
- `data/fte-pendencias.json` separa 2 pendências do Anexo I e 3 entradas antigas fora do Anexo I; estas últimas não são consideradas atividades vigentes e não são classificadas como revogadas sem evidência.

Para futuras versões das FTEs, instale beautifulsoup4 e requests e execute `python scripts/import_ftes.py`. Confira `data/fte-pendencias.json` e os campos pendentes antes do build. O importador percorre a paginação, confronta código e versão do SEI e conserva versões anteriores; bloqueia perdas, duplicidade ou regressão de versão/datas no acervo vigente. Páginas de códigos extintos não são reativadas mesmo que permaneçam no índice do portal. Quando outra norma alterar o Anexo I, revise primeiro a tabela legal e as transições com base na publicação oficial, depois importe; não use a simples presença no índice como prova de vigência.

Execute `npm run test:fte` para verificar o parser, código 21-90 com espaço interno no SEI, prioridade de 18-1 e filtro PF/PJ, código histórico, destinos, pendências, escopo das FTEs 17-61/18-1 e ausência de códigos extintos nas relações CNAE. A atualização entra em produção somente com a publicação do Worker; a abertura/merge do PR não altera automaticamente o site.

A conferência da hierarquia usou a consulta abaixo. Os 1.331 caminhos (subclasse, classe, grupo, divisão e seção) coincidiram com o snapshot após remover a pontuação de apresentação.

```sql
SELECT subclasse, classe, grupo, divisao, secao
FROM `basedosdados.br_bd_diretorios_brasil.cnae_2`
WHERE indicador_cnae_2_3 = 1
ORDER BY subclasse
```
O snapshot existente possui ainda 9900-8/00, ausente no resultado filtrado do diretório.
