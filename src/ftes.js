const nomesCategorias = {
  "1": "Extração e Tratamento de Minerais",
  "2": "Indústria de Produtos Minerais Não Metálicos",
  "3": "Indústria Metalúrgica",
  "4": "Indústria Mecânica",
  "5": "Indústria de Material Elétrico, Eletrônico e Comunicações",
  "6": "Indústria de Material de Transporte",
  "7": "Indústria de Madeira",
  "8": "Indústria de Papel e Celulose",
  "9": "Indústria de Borracha",
  "10": "Indústria de Couros e Peles",
  "11": "Indústria Têxtil, de Vestuário, Calçados e Artefatos de Tecidos",
  "12": "Indústria de Produtos de Matéria Plástica",
  "13": "Indústria do Fumo",
  "14": "Indústrias Diversas",
  "15": "Indústria Química",
  "16": "Indústria de Produtos Alimentares e Bebida",
  "17": "Serviços de Utilidade",
  "18": "Transporte, Terminais, Depósitos e Comércio",
  "19": "Turismo",
  "20": "Uso de Recursos Naturais",
  "21": "Atividades sujeitas a controle e fiscalização ambiental não relacionadas no Anexo VIII da Lei nº 6.938/1981",
  "22": "Atividades sujeitas a controle e fiscalização ambiental não relacionadas no Anexo VIII da Lei nº 6.938/1981 – Obras civis"
};
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const linkFte = (href,label) => '<a href="'+escapeHtml(href)+'">'+escapeHtml(label)+'</a>';
const digits = s => s.replace(/\D/g,'');
// O índice vigente e o arquivo histórico são separados. Uma consulta exata
// por código extinto ainda o encontra, mas nunca o recomenda como vigente.
function historicosExtintos() {
  return (typeof fteHistorico === 'undefined' ? [] : fteHistorico).filter(
    f=>f.situacao==='incorporada'||f.situacao==='revogada');
}
function historicoDe(codigo) {
  return (typeof fteHistorico === 'undefined' ? [] : fteHistorico).filter(f=>f.codigo===codigo);
}
function etiquetaHistorica(f) {
  const data = (f.alterado_em||'').split('-').reverse().join('/');
  return (f.situacao==='incorporada'?'Código incorporado em '+f.sucessor:'Código revogado sem incorporação')+' desde '+data+'.';
}
function avisoHistorico(f) {
  return '<p class="fte-historico"><strong>Histórico: '+escapeHtml(etiquetaHistorica(f))+'</strong> '+
    (f.sucessor?' Consulte '+linkFte('/ftes?q='+encodeURIComponent(f.sucessor),'a FTE vigente '+f.sucessor)+'. ':'')+
    linkFte(f.fonte_situacao,'Fonte oficial do Ibama')+'.</p>';
}
function anexoDe(codigo) {
  if (typeof fteAnexo === 'undefined' || !fteAnexo[codigo]) return null;
  const a = fteAnexo[codigo];
  return {...a,fonte:fteTransicoes.norma+'#page='+a.pagina_pdf};
}
function tipoPessoa(f, pessoa) {
  // O enquadramento vigente deriva do Anexo I. As notas e respostas da
  // ficha são conservadas em separado (inclusive divergências e ausências).
  const a = f.situacao==='incorporada'||f.situacao==='revogada'?null:anexoDe(f.codigo);
  return (a?.[pessoa]||f[pessoa]||'').replace(/\s/g,'');
}
function divergenciasPessoa(f) {
  if (f.documento==='pendente') return [];
  const a=anexoDe(f.codigo);
  if(!a) return [];
  return ['pj','pf'].filter(k=>!f[k]||fold(f[k]).replace(/\s/g,'').split('(')[0]!==fold(a[k]))
    .map(k=>({campo:k,fte:f[k]||null,anexo:a[k]}));
}
function registrosSemFicha() {
  if (typeof fteAnexo === 'undefined') return [];
  const indexed = new Set(ftes.map(f=>f.codigo));
  return Object.values(fteAnexo).filter(a=>!indexed.has(a.codigo))
    .map(a=>({codigo:a.codigo,categoria:a.codigo.split('-')[0],atividade:a.titulo,
      trechos:{},documento:'pendente',situacao:'vigente',fonte_normativa:anexoDe(a.codigo).fonte}));
}
function relacionadas(code) {
  return ftes.flatMap(({codigo,atividade,sei,referencias}) => {
    const refs = referencias.filter(r => {
      const n = digits(r.codigo);
      return (n.length===7 && n===code) || (fold(r.nivel)==='classe' && n.length===5 && code.startsWith(n));
    });
    return refs.length ? [{codigo,atividade,sei,referencias:refs}] : [];
  });
}
function paginaFte(titulo,body) {
  return asset(html.slice(0,html.indexOf('<main')).replace('<script src="/app.js" defer></script>','').replace('<title>Consulta CNAE','<title>'+escapeHtml(titulo)+' · Consulta CNAE').replace('href="#api"','href="/#api"').replace('<body>', '<body class="catalogo-ibama">').replace(' aria-current="page"', '').replace('href="/ftes"', 'aria-current="page" href="/ftes"')+
    '<main class="fte"><header class="fte-capa"><div class="wrap"><h1>'+escapeHtml(titulo)+'</h1><p>Pesquise nas Fichas Técnicas de Enquadramento do Ibama.</p></div></header>'+body+'</main></body></html>','text/html');
}
function selecao(name,label,options,value) {
  return '<label>'+label+' <select name="'+name+'">'+options.map(([v,t])=>'<option value="'+escapeHtml(v)+'" '+(v===value?'selected':'')+'>'+escapeHtml(t)+'</option>').join('')+'</select></label>';
}
function rotaFte(url) {
  const path=url.pathname,p=url.searchParams,api=path.startsWith('/api/');
  if(path==='/api/v1/ftes/pendencias') return json(pendencias);
  if(path==='/api/v1/ftes/transicoes') return json(fteTransicoes);
  const rel=path.match(/^\/api\/v1\/cnae\/(\d{7})\/ftes$/);
  if(rel) return Object.hasOwn(snapshot.entries,rel[1])?json(relacionadas(rel[1])):json({erro:'cnae_nao_encontrado'},404);
  const match=path.match(/^(?:\/api\/v1)?\/ftes(?:\/(\d+-\d+))?$/);
  if(!match) return json({erro:'rota_nao_encontrada'},404);
  if(match[1]) {
    const current=ftes.find(v=>v.codigo===match[1])||registrosSemFicha().find(v=>v.codigo===match[1]);
    const f=current||historicosExtintos().find(v=>v.codigo===match[1]);
    if (!f) return json({erro:'fte_nao_encontrada'},404);
    if (!api) {
      if (current && f.documento!=='pendente') return Response.redirect(f.sei,302);
      if (f.documento==='pendente') return paginaFte(f.codigo+' · '+f.atividade,'<div class="wrap"><p>Atividade vigente no Anexo I, mas a ficha técnica não foi confirmada; não há texto de enquadramento indexado.</p><p>'+linkFte(f.fonte_normativa,'Consultar o Anexo I oficial')+'</p></div>');
      return paginaFte(f.codigo+' · '+f.atividade,'<div class="wrap">'+avisoHistorico(f)+
        '<p>'+linkFte(f.sei,'Consultar documento histórico (versão '+f.versao+')')+'</p>'+
        '<p>'+linkFte('/ftes','Voltar à consulta de FTEs')+'</p></div>');
    }
    const {codigo,atividade,categoria,versao,data,disponibilizacao,sei,origem,pf,pj,nota_versionamento,outras_atividades,situacao,alterado_em,sucessor,fonte_situacao} = f;
    return json({codigo,atividade,categoria,versao,data,disponibilizacao,sei,origem,pf,pj,nota_versionamento,outras_atividades,
      situacao:situacao||'vigente',documento:f.documento||'confirmado',anexo_i:current?anexoDe(codigo):null,
      divergencias_pessoa:current?divergenciasPessoa(f):[],alterado_em,sucessor,fonte_situacao,historico:historicoDe(codigo).filter(h=>h.sei!==f.sei)});
  }
  const q=fold((p.get('q')||'').trim()).replace(/^(\d+)\s*[-–—]\s*(\d+)$/, '$1-$2'),cat=p.get('categoria'),person=p.get('pessoa');
  const page=Number(p.get('pagina')??1),limit=Number(p.get('limite')??20);
  if(!Number.isInteger(page)||page<1||!Number.isInteger(limit)||limit<1||limit>100||q.length>200) return invalid('Confira a consulta e a paginação.');
  const words=q.split(/\s+/);
  const incluirHistorico = p.get('historico')==='1';
  const extintos = historicosExtintos();
  const extintoExato = extintos.find(f=>f.codigo===q);
  const baseConsulta = [...ftes,...registrosSemFicha(),...extintos.filter(f=>incluirHistorico||f.codigo===q)];
  baseConsulta.sort((a,b)=>a.codigo.localeCompare(b.codigo,'pt-BR',{numeric:true}));
  const matches=text=>words.every(w=>fold(text).includes(w));
  const rows=[];
  for(const f of baseConsulta) {
    if(cat && cat!==f.categoria || person && (!['pf','pj'].includes(person)||!/^sim/i.test(tipoPessoa(f,person)))) continue;
    const trechos=[];
    if(q) for(const [tipo,lines] of Object.entries(f.trechos||{})) for(const trecho of lines) if(matches(trecho)) trechos.push({tipo,trecho});
    if(q) for(const trecho of f.outras_atividades||[]) if(matches(trecho)) trechos.push({tipo:'Outras atividades',trecho});
    if(!q || matches(f.codigo+' '+f.atividade+' '+(anexoDe(f.codigo)?.titulo||''))||trechos.length||f.codigo===extintoExato?.sucessor) {
      const {codigo,atividade,sei,situacao,alterado_em,sucessor,fonte_situacao,versao,disponibilizacao}=f;
      const anexo = situacao&&situacao!=='vigente'?null:anexoDe(codigo);
      rows.push({codigo,atividade,sei,trechos,situacao:situacao||'vigente',alterado_em,sucessor,fonte_situacao,versao,disponibilizacao,
        documento:f.documento||'confirmado',anexo_i:anexo,divergencias_pessoa:anexo?divergenciasPessoa(f):[]});
    }
  }
  if(/^\d+-\d+$/.test(q)) {
    const prioridade=f=>f.codigo===q?2:f.codigo===extintoExato?.sucessor?1:0;
    rows.sort((a,b)=>prioridade(b)-prioridade(a));
  }
  const itens=rows.slice((page-1)*limit,page*limit);
  if(api) return json({total:rows.length,pagina:page,limite:limit,itens});
  const cats=[...new Set(ftes.map(f=>f.categoria))].sort((a,b)=>Number(a)-Number(b));
  const grupos = new Map();
  for (const ficha of rows) {
    const categoria = ficha.codigo.split('-')[0];
    if (!grupos.has(categoria)) grupos.set(categoria, []);
    grupos.get(categoria).push(ficha);
  }
  const lista = Array.from(grupos, ([categoria, fichas]) => {
    const itens = fichas.map(f => {
      const historico = f.situacao!=='vigente';
      const href=historico||f.documento==='pendente'?'/ftes/'+f.codigo:f.sei;
      const documento = '<a target="_blank" rel="noopener noreferrer" href="'+escapeHtml(href)+'"><span class="fte-codigo">'+escapeHtml(f.codigo)+'</span><span>'+escapeHtml(f.anexo_i?.titulo||f.atividade)+(f.versao?'<small class="fte-documento-versao">Versão '+escapeHtml(f.versao)+' · disponibilizada em '+escapeHtml(f.disponibilizacao)+'</small>':'')+'</span><span aria-hidden="true">↗</span></a>';
      const trechos = f.trechos.slice(0,4).map(x => '<p><strong>'+escapeHtml(x.tipo)+'</strong> '+escapeHtml(x.trecho)+'</p>').join('');
      const alerta=f.documento==='pendente'?
        '<p class="fte-historico"><strong>Atividade vigente; FTE não confirmada.</strong> Consulte '+linkFte(f.anexo_i.fonte,'o Anexo I oficial')+'.</p>':
        f.divergencias_pessoa.length?
        '<p class="fte-historico"><strong>Confira o tipo de pessoa no Anexo I vigente.</strong> A ficha diverge ou não informa '+escapeHtml(f.divergencias_pessoa.map(d=>d.campo.toUpperCase()).join(', '))+'. '+linkFte(f.anexo_i.fonte,'Fonte normativa')+'.</p>':'';
      return '<li>'+documento+(historico?avisoHistorico(f):'')+alerta+trechos+'</li>';
    }).join('');
    return '<section class="fte-grupo"><h3><small>Categoria '+escapeHtml(categoria)+'</small>'+escapeHtml(nomesCategorias[categoria])+'</h3><ul class="indice-fte">'+itens+'</ul></section>';
  }).join('');
  const filtros = '<form><label>Atividade, palavra-chave ou código da FTE<input type="search" maxlength="200" name="q" placeholder="Ex.: limpeza de fossas" value="'+escapeHtml(p.get('q'))+'"></label>'+
    selecao('categoria','Categoria',[['','Todas as categorias'],...cats.map(c=>[c,c+" · "+nomesCategorias[c]])],cat)+
    selecao('pessoa','Tipo de pessoa',[['','Todos'],['pf','Pessoa física'],['pj','Pessoa jurídica']],person)+'<button>Buscar</button><label class="fte-incluir-historico"><input type="checkbox" name="historico" value="1" '+(incluirHistorico?'checked':'')+'> Incluir códigos extintos</label></form>';
  const count = rows.filter(f=>f.situacao==='vigente').length;
  const historicalCount = rows.length-count;
  const contagem = rows.length ? count+(count===1?' atividade vigente encontrada':' atividades vigentes encontradas')+(historicalCount?' + '+historicalCount+' histórico(s)':'') : 'Sem correspondências nas FTEs';
  const resultado = lista || '<p class="fte-vazio">Tente outra palavra-chave ou amplie os filtros. '+linkFte('/ftes','Limpar busca')+'</p>';
  const fonte = linkFte('/api/v1/ftes/pendencias','Pendências da importação')+' · '+linkFte(fteTransicoes.fonte,'Mudanças vigentes desde 28/12/2026');
  return paginaFte('Consultar CTF e FTEs IBAMA','<div class="wrap">'+filtros+
    '<div class="fte-contagem"><h2>'+contagem+'</h2><p>Os documentos do Ibama abrem em outra guia.</p></div>'+
    resultado+'<footer>'+ftes.length+' FTEs confirmadas · '+registrosSemFicha().length+' atividades sem FTE confirmada · '+extintos.length+' códigos extintos preservados · '+fonte+'</footer></div>');
}
