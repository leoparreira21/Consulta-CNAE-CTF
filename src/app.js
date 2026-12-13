const form = document.querySelector('#search');
const query = document.querySelector('#query');
const section = document.querySelector('#section');
const results = document.querySelector('#results');
const status = document.querySelector('#status');
const pages = document.querySelector('#pages');
const previous = document.querySelector('#prev');
const next = document.querySelector('#next');
let active;
let page = 1;
const pageSize = 12;

function make(tag, value, className) {
  const element = document.createElement(tag);
  if (value) element.textContent = value;
  if (className) element.className = className;
  return element;
}

function anchor(title, href) {
  const link = make('a', title);
  link.href = href;
  return link;
}

async function fetchJson(path, signal) {
  const response = await fetch(path, { signal });
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(body.mensagem ?? 'A consulta está temporariamente indisponível.');
    error.status = response.status;
    throw error;
  }
  return body;
}

function noteLine(line) {
  const item = make('li');
  const codePattern = /\b\d{4}-\d\/\d{2}\b/g;
  let start = 0;
  for (const match of line.matchAll(codePattern)) {
    const [code] = match;
    item.append(line.slice(start, match.index), anchor(code, '/?q=' + code.replace(/\D/g, '') + '#consulta'));
    start = match.index + code.length;
  }
  item.append(line.slice(start));
  return item;
}

function renderNotes(parent, lines, title, kind) {
  if (!lines.length) return;
  const block = make('div', null, 'note ' + kind);
  const list = make('ul');
  list.append(...lines.map(noteLine));
  block.append(make('h4', title), list);
  parent.append(block);
}

function renderDetail(data) {
  const card = make('article', null, 'detail-card');
  const title = make('div', null, 'detail-title');
  title.append(make('span', data.codigo_formatado, 'code'), make('h3', data.denominacao));
  const actions = make('div', null, 'actions');
  actions.append(anchor('Ficha no IBGE', data.fonte.ficha), anchor('Ver JSON', '/api/v1/cnae/' + data.codigo));
  title.append(actions);
  const main = make('div', null, 'detail-layout');
  const activity = make('div', null, 'activity');
  activity.append(make('h4', 'Atividades e notas explicativas', 'section-title'));
  renderNotes(activity, data.notas.inclui, 'Inclui', 'included');
  renderNotes(activity, data.notas.inclui_tambem, 'Inclui também', 'included');
  renderNotes(activity, data.notas.exclui, 'Exclui', 'excluded');
  renderNotes(activity, data.notas.observacoes, 'Observações', 'neutral');
  const descriptors = make('details', null, 'descriptors');
  descriptors.open = true;
  descriptors.append(make('summary', 'Descritores oficiais (' + data.total_descritores + ')'));
  const list = make('ul');
  list.append(...data.descritores.map(line => make('li', line.toLocaleLowerCase('pt-BR'))));
  descriptors.append(list);
  activity.append(descriptors);
  const related = make('section', null, 'related-ftes');
  related.append(make('h4', 'Fichas do Ibama relacionadas'));
  for (const ficha of data.fichas_ibama) {
    const documento = anchor(ficha.codigo + ' · ' + ficha.atividade, ficha.sei);
    documento.target = '_blank';
    documento.rel = 'noopener noreferrer';
    related.append(documento);
    for (const ref of ficha.referencias) documento.append(make('p', ref.nivel + ' ' + ref.codigo + ' · ' + ref.trecho));
  }
  if (!data.fichas_ibama.length) related.append(make('p','Nenhuma referência expressa localizada no índice.'), anchor('Buscar pela atividade exercida','/ftes?q=' + encodeURIComponent(data.denominacao)));
  const sidebar = make('aside', null, 'hierarchy');
  sidebar.append(make('h4', 'Hierarquia CNAE'));
  const labels = { secao: 'Seção', divisao: 'Divisão', grupo: 'Grupo', classe: 'Classe' };
  const lineage = make('dl');
  for (const [key, { codigo, denominacao }] of Object.entries(data.hierarquia)) {
    lineage.append(make('dt', labels[key] + ' ' + codigo), make('dd', denominacao));
  }
  sidebar.append(lineage, related);
  main.append(activity, sidebar);
  card.append(title, main);
  results.append(card);
}

function renderList(items) {
  const list = make('ul', null, 'result-list');
  for (const item of items) {
    const row = make('li');
    const link = anchor('', '/?q=' + item.codigo + '#consulta');
    const text = make('div');
    text.append(make('strong', item.denominacao));
    if (item.descritor_encontrado) text.append(make('span', item.descritor_encontrado.toLocaleLowerCase('pt-BR')));
    link.append(make('span', item.codigo_formatado, 'code'), text, make('span', 'Ver atividades', 'row-action'));
    row.append(link);
    list.append(row);
  }
  results.append(list);
}

async function run() {
  active?.abort();
  const controller = new AbortController();
  active = controller;
  const q = query.value.trim();
  const code = /^\d[\d.\/\-\s]*$/.test(q) ? q.replace(/\D/g, '') : '';
  const filters = new URLSearchParams({ q, secao: section.value, pagina: String(page), limite: String(pageSize) });
  const address = new URL(location.href);
  for (const [key, value] of [['q', q], ['secao', section.value], ['pagina', page > 1 ? page : '']]) {
    if (value) address.searchParams.set(key, value);
    else address.searchParams.delete(key);
  }
  history.replaceState(null, '', address);
  status.textContent = 'Buscando…';
  results.replaceChildren();
  pages.hidden = true;
  try {
    const exact = code.length === 7 && !section.value;
    const data = await fetchJson('/api/v1/cnae' + (exact ? '/' + code : '?' + filters), controller.signal);
    if (controller.signal.aborted) return;
    if (exact) {
      status.textContent = 'Subclasse encontrada';
      renderDetail(data);
      return;
    }
    if (!data.resultados.length) {
      status.textContent = 'Nenhum resultado';
      results.append(make('p', 'Confira o código, tente outra atividade ou altere a seção selecionada.', 'empty'));
      return;
    }
    status.textContent = data.total.toLocaleString('pt-BR') + (data.total === 1 ? ' subclasse encontrada' : ' subclasses encontradas');
    renderList(data.resultados);
    const last = Math.ceil(data.total / pageSize);
    pages.hidden = last < 2;
    previous.disabled = page <= 1;
    next.disabled = page >= last;
    document.querySelector('#page-label').textContent = 'Página ' + page + ' de ' + last;
  } catch (error) {
    if (controller.signal.aborted) return;
    status.textContent = error.status === 404 ? 'CNAE não encontrado'
      : error.status === 400 ? 'Consulta inválida' : 'Consulta indisponível';
    results.append(make('p', error instanceof SyntaxError ? 'Não foi possível interpretar a resposta da API.' : error.message, 'empty'));
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  page = 1;
  run();
});
document.querySelectorAll('[data-code]').forEach(button => button.addEventListener('click', () => {
  query.value = button.dataset.code;
  section.value = '';
  page = 1;
  run();
}));
section.addEventListener('change', () => { page = 1; run(); });
previous.addEventListener('click', () => { page -= 1; run(); });
next.addEventListener('click', () => { page += 1; run(); });

async function initialize() {
  const initial = new URLSearchParams(location.search);
  query.value = initial.get('q') ?? '3702-9/00';
  const initialPage = Number(initial.get('pagina') ?? 1);
  if (Number.isInteger(initialPage) && initialPage >= 1 && initialPage <= 2000) page = initialPage;
  try {
    const meta = await fetchJson('/api/v1/meta');
    for (const [code, title] of Object.entries(meta.secoes)) {
      section.add(new Option(code + ' · ' + title.toLocaleLowerCase('pt-BR'), code));
    }
    if (!active) section.value = initial.get('secao') ?? '';
  } catch {
    section.disabled = true;
  }
  if (!active) run();
}
initialize();
