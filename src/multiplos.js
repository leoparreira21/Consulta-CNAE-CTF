// Aceita a grafia CONCLA, a grafia do cartão CNPJ e os sete dígitos.
function parseSubclasses(input) {
  const tokens = input.trim().split(/[\s,;|]+/).filter(Boolean);
  const codes = new Set();
  const invalid = [];
  for (const token of tokens) {
    if (!/^\d{2}\.?\d{2}-?\d[/-]?\d{2}$/.test(token)) {
      invalid.push(token);
      continue;
    }
    const code = token.replace(/\D/g, '');
    if (Object.hasOwn(snapshot.entries, code)) codes.add(code);
    else invalid.push(token);
  }
  return {codes:[...codes], invalid};
}

function multiCard(item, principal) {
  const label = principal ? 'Principal' : 'Secundário';
  const refs = item.fichas_ibama.map(f =>
    '<li><a href="'+escapeHtml(f.sei)+'" target="_blank" rel="noopener noreferrer">'+escapeHtml(f.codigo+' · '+f.atividade)+'</a></li>');
  return '<article class="multi-card"><small>'+label+'</small><h3><span>'+item.codigo_formatado+'</span>'+escapeHtml(item.denominacao)+'</h3>'+
    '<p>'+escapeHtml(item.hierarquia.grupo.denominacao)+'</p>'+
    (refs.length?'<details><summary>Fichas do Ibama relacionadas ('+refs.length+')</summary><ul>'+refs.join('')+'</ul></details>':'')+
    '<a href="/?q='+item.codigo+'">Consultar notas e descritores</a></article>';
}

// Termos específicos da denominação permitem reconhecer um produto em divisões diferentes.
const genericTerms = new Set(('atividades serviços comércio varejista atacadista fabricação produção produtos artigos outras outros especificados especificadas anteriormente especializado especializada exceto equipamentos máquinas partes peças diversos diversas geral gestão relacionados relacionadas prestação manutenção instalação reparação exploração cultivo criação beneficiamento distribuição transporte processamento').split(' '));
function activityTerms(title) {
  return (title.toLocaleLowerCase('pt-BR').match(/[\p{L}]{4,}/gu) || []).filter(word => !genericTerms.has(word));
}

function multiAnalysis(items) {
  const [principal,...secondary] = items;
  const shared = ['classe','grupo','divisao'].find(level =>
    secondary.every(item => item.hierarquia[level].codigo === principal.hierarquia[level].codigo));
  const secondaryTerms = secondary.map(item => new Set(activityTerms(item.denominacao).map(fold)));
  const commonTerms = [...new Set(activityTerms(principal.denominacao))].filter(word => secondaryTerms.every(set => set.has(fold(word))));
  let summary = shared
    ? 'O conjunto sugere uma operação de '+principal.hierarquia[shared].denominacao.toLocaleLowerCase('pt-BR')+
      ', centrada em '+principal.denominacao.toLocaleLowerCase('pt-BR')+'.'
    : 'O cadastro aponta para '+principal.denominacao.toLocaleLowerCase('pt-BR')+
      ' como atividade central. A hierarquia dos códigos não sustenta uma única operação que explique todo o conjunto.';
  if (!shared && commonTerms.length) {
    const theme = commonTerms.join(', ');
    summary = 'Uma hipótese é uma operação ligada a “'+theme+'”, com '+principal.denominacao.toLocaleLowerCase('pt-BR')+
      ' como atividade principal. Esse vocabulário aparece na denominação de todos os códigos, em diferentes divisões da CNAE. Confirme se descrevem etapas da mesma operação.';
  }
  if (!secondary.length) summary = 'O único código informado aponta para '+principal.denominacao.toLocaleLowerCase('pt-BR')+'. Não há atividade secundária informada para combinar.';
  const lines = secondary.map(item => {
    const level = ['classe','grupo','divisao','secao'].find(k=>item.hierarquia[k].codigo===principal.hierarquia[k].codigo);
    const names = {classe:'classe',grupo:'grupo',divisao:'divisão',secao:'seção'};
    const reason = level ? 'Compartilha '+names[level]+' com o principal ('+principal.hierarquia[level].denominacao+').'
      : 'Pertence a outra seção. Pode representar uma frente independente.';
    return '<li><strong>'+item.codigo_formatado+' · '+escapeHtml(item.denominacao)+'</strong> '+escapeHtml(reason)+'</li>';
  });
  return '<section class="multi-analysis"><h2>Hipótese de atividade integrada</h2><p>'+escapeHtml(summary)+'</p><ul>'+lines.join('')+'</ul>'+
    '<p>Hipótese baseada no principal declarado e na hierarquia CNAE 2.3. Para confirmar, verifique quais serviços ou produtos são efetivamente oferecidos e se as atividades atendem ao mesmo contrato ou processo.</p>'+fteReview(items)+'</section>';
}

function multiPage(params) {
  const primary = params.get('principal') || '';
  const secondary = params.get('secundarios') || '';
  let output = '';
  if (params.has('principal') || params.has('secundarios')) {
    const first = parseSubclasses(primary);
    const rest = parseSubclasses(secondary);
    const principal = first.codes.length === 1 && !first.invalid.length ? first.codes[0] : null;
    const errors = [];
    if (!principal) errors.push('Informe um único CNAE principal válido.');
    if (rest.invalid.length) errors.push('Confira os secundários não reconhecidos: '+rest.invalid.join(', ')+'.');
    const others = rest.codes.filter(code => code !== principal);

    const items = [...(principal?[principal]:[]),...others].map(detail);
    output = '<section class="wrap workspace"><h2>Resultado da consulta</h2>'+
      (errors.length?'<p class="multi-error">'+escapeHtml(errors.join(' '))+'</p>':'')+
      '<div class="multi-grid">'+items.map(item=>multiCard(item,item.codigo===principal)).join('')+'</div>'+
      (errors.length?'':multiAnalysis(items))+'</section>';
  }
  const header = html.slice(0, html.indexOf('<main'))
    .replace('/app.js', '/cartao.js')
    .replace('<title>Consulta CNAE', '<title>Múltiplos CNAEs · Consulta CNAE')
    .replace('href="#api"', 'href="/#api"');
  return asset(header+`<main class="cnae-multi">
    <header class="fte-capa">
      <div class="wrap">
        <h1>Múltiplos CNAEs</h1>
        <p>Consulte as atividades principal e secundárias de uma empresa e analise os CNAEs em conjunto.</p>
      </div>
    </header>
    <div class="wrap">
      <div class="multi-painel">
        <div class="multi-cabecalho">
          <h2 id="titulo-importacao">Obter CNAEs do cartão CNPJ</h2>
          <a href="/">Consulta individual</a>
        </div>
        <form id="importador" aria-labelledby="titulo-importacao">
          <label>Método de consulta
            <select id="origem">
              <option value="cnpj">Número do CNPJ</option>
              <option value="texto">Texto completo do cartão</option>
              <option value="pdf">PDF do cartão</option>
              <option value="imagem">Print dos CNAEs (Ctrl+V)</option>
            </select>
          </label>
          <label data-origem="cnpj">Número do CNPJ
            <input name="numero" required placeholder="00.000.000/0001-00">
          </label>
          <label data-origem="texto" hidden>Texto completo do cartão
            <textarea name="texto" required rows="4"></textarea>
          </label>
          <label data-origem="pdf" hidden>PDF do cartão (digitalizado ou com texto)
            <input type="file" name="arquivo" required accept="application/pdf,.pdf">
          </label>
          <div data-origem="imagem" id="colar-imagem" tabindex="0" hidden>
            Área para colar o recorte do cartão CNPJ
            <canvas id="previa-recorte" aria-label="Recorte do cartão colado" hidden></canvas>
          </div>
          <button type="submit">Identificar CNAEs</button>
          <p class="colar-aviso">Para importar um print, cole com <kbd>Ctrl+V</kbd> ou <kbd>⌘V</kbd>. Inclua os títulos das atividades principal e secundárias.</p>
          <p id="aviso-importacao" role="status"></p>
        </form>
        <h2 id="titulo-revisao">Informar ou conferir CNAEs</h2>
        <form class="multi-form" action="/multiplos" aria-labelledby="titulo-revisao">
          <section id="revisao-ocr" hidden aria-label="Conferência do OCR"></section>
          <label>CNAE principal
            <input required name="principal" value="${escapeHtml(primary)}" placeholder="3702-9/00">
          </label>
          <label>CNAEs secundários
            <textarea name="secundarios" rows="2" aria-describedby="separadores" placeholder="3701-1/00, 8122-2/00">${escapeHtml(secondary)}</textarea>
          </label>
          <small id="separadores">Separe os códigos por vírgula, espaço ou quebra de linha.</small>
          <button>Consultar conjunto</button>
        </form>
      </div>
    </div>
    ${output}</main></body></html>`, 'text/html');
}

function fteReview(items) {
  const explicit = new Map();
  for (const item of items) {
    for (const ficha of item.fichas_ibama) {
      if (!explicit.has(ficha.codigo)) explicit.set(ficha.codigo,{ficha,motivos:new Set()});
      for (const r of ficha.referencias) explicit.get(ficha.codigo).motivos.add(item.codigo_formatado+' · '+r.nivel+' '+r.codigo+' · '+r.trecho);
    }
  }
  const link = f => '<a target="_blank" rel="noopener noreferrer" href="'+escapeHtml(f.sei)+'">'+escapeHtml(f.codigo+' · '+f.atividade)+'</a>';
  const official = [...explicit.values()].map(({ficha,motivos})=>'<li>'+link(ficha)+'<ul>'+[...motivos].map(m=>'<li>'+escapeHtml(m)+'</li>').join('')+'</ul></li>').join('');
  const melhores = new Map();
  for (const item of items) for (const hit of sugestoesFte[item.codigo] || []) {
    const f=ftes[hit.fi];
    if (melhores.has(f.codigo) && melhores.get(f.codigo).score>=hit.score) continue;
    melhores.set(f.codigo,{f,item,score:hit.score,frase:hit.di===0?item.denominacao:item.descritores[hit.di-1],tipo:hit.tipo,trecho:f.trechos[hit.tipo][hit.i]});
  }
  const suggestions=[...melhores.values()];
  const lexical=suggestions.sort((a,b)=>b.score-a.score).slice(0,5).map(s=>'<li>'+link(s.f)+'<p>'+escapeHtml(s.item.codigo_formatado+' · '+s.frase)+'</p><p><strong>'+escapeHtml(s.tipo)+'</strong> · '+escapeHtml(s.trecho)+'</p></li>').join('');
  return '<h3>FTEs do Ibama para conferir</h3><h4>Referências expressas</h4>'+(official?'<ul>'+official+'</ul>':'<p>Nenhuma referência expressa localizada para os códigos informados.</p>')+
    '<h4>Correspondência por atividade</h4>'+(lexical?'<ul>'+lexical+'</ul>':'<p>Nenhum trecho adicional localizado pelos termos da atividade.</p>')+
    '<p>Confira a atividade exercida, o tipo de pessoa e as inclusões, exclusões e condições da ficha antes de avaliar a inscrição no CTF/APP.</p>';
}
