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
  return asset(html.slice(0,html.indexOf('<main')).replace('<script src="/app.js" defer></script>','').replace('<title>Consulta CNAE','<title>'+escapeHtml(titulo)+' · Consulta CNAE').replace('href="#api"','href="/#api"').replace('<body>', '<body class="catalogo-ibama">').replace('href="/ftes"', 'aria-current="page" href="/ftes"')+
    '<main class="fte"><header class="fte-capa"><div class="wrap"><h1>'+escapeHtml(titulo)+'</h1><p>Pesquise nas Fichas Técnicas de Enquadramento do Ibama.</p></div></header>'+body+'</main></body></html>','text/html');
}
function selecao(name,label,options,value) {
  return '<label>'+label+' <select name="'+name+'">'+options.map(([v,t])=>'<option value="'+escapeHtml(v)+'" '+(v===value?'selected':'')+'>'+escapeHtml(t)+'</option>').join('')+'</select></label>';
}
function rotaFte(url) {
  const path=url.pathname,p=url.searchParams,api=path.startsWith('/api/');
  if(path==='/api/v1/ftes/pendencias') return json(pendencias);
  const rel=path.match(/^\/api\/v1\/cnae\/(\d{7})\/ftes$/);
  if(rel) return Object.hasOwn(snapshot.entries,rel[1])?json(relacionadas(rel[1])):json({erro:'cnae_nao_encontrado'},404);
  const match=path.match(/^(?:\/api\/v1)?\/ftes(?:\/(\d+-\d+))?$/);
  if(!match) return json({erro:'rota_nao_encontrada'},404);
  if(match[1]) {
    const f=ftes.find(v=>v.codigo===match[1]);
    if (!f) return json({erro:'fte_nao_encontrada'},404);
    if (!api) return Response.redirect(f.sei,302);
    const {codigo,atividade,categoria,versao,data,sei,origem,pf,pj} = f;
    return json({codigo,atividade,categoria,versao,data,sei,origem,pf,pj});
  }
  const q=fold((p.get('q')||'').trim()).replace(/^(\d+)\s*[-–—]\s*(\d+)$/, '$1-$2'),cat=p.get('categoria'),person=p.get('pessoa');
  const page=Number(p.get('pagina')??1),limit=Number(p.get('limite')??20);
  if(!Number.isInteger(page)||page<1||!Number.isInteger(limit)||limit<1||limit>100||q.length>200) return invalid('Confira a consulta e a paginação.');
  const words=q.split(/\s+/);
  const matches=text=>words.every(w=>fold(text).includes(w));
  const rows=[];
  for(const f of ftes) {
    if(cat && cat!==f.categoria || person && (!['pf','pj'].includes(person)||!/^sim/i.test((f[person]||'').replace(/\s/g,'')))) continue;
    const trechos=[];
    if(q) for(const [tipo,lines] of Object.entries(f.trechos)) for(const trecho of lines) if(matches(trecho)) trechos.push({tipo,trecho});
    if(!q || matches(f.codigo+' '+f.atividade)||trechos.length) rows.push({codigo:f.codigo,atividade:f.atividade,sei:f.sei,trechos});
  }
  if(/^\d+-\d+$/.test(q)) rows.sort((a,b)=>Number(b.codigo===q)-Number(a.codigo===q));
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
      const documento = '<a target="_blank" rel="noopener noreferrer" href="'+escapeHtml(f.sei)+'"><span class="fte-codigo">'+escapeHtml(f.codigo)+'</span><span>'+escapeHtml(f.atividade)+'</span><span aria-hidden="true">↗</span></a>';
      const trechos = f.trechos.slice(0,4).map(x => '<p><strong>'+escapeHtml(x.tipo)+'</strong> '+escapeHtml(x.trecho)+'</p>').join('');
      return '<li>'+documento+trechos+'</li>';
    }).join('');
    return '<section class="fte-grupo"><h3><small>Categoria '+escapeHtml(categoria)+'</small>'+escapeHtml(nomesCategorias[categoria])+'</h3><ul class="indice-fte">'+itens+'</ul></section>';
  }).join('');
  const filtros = '<form><label>Atividade, palavra-chave ou código da FTE<input type="search" maxlength="200" name="q" placeholder="Ex.: limpeza de fossas" value="'+escapeHtml(p.get('q'))+'"></label>'+
    selecao('categoria','Categoria',[['','Todas as categorias'],...cats.map(c=>[c,c+" · "+nomesCategorias[c]])],cat)+
    selecao('pessoa','Tipo de pessoa',[['','Todos'],['pf','Pessoa física'],['pj','Pessoa jurídica']],person)+'<button>Buscar</button></form>';
  const contagem = rows.length ? rows.length+(rows.length===1?' ficha encontrada':' fichas encontradas') : 'Sem correspondências nas FTEs';
  const resultado = lista || '<p class="fte-vazio">Tente outra palavra-chave ou amplie os filtros. '+linkFte('/ftes','Limpar busca')+'</p>';
  const fonte = linkFte('/api/v1/ftes/pendencias','Pendências da importação');
  return paginaFte('Consultar CTF e FTEs IBAMA','<div class="wrap">'+filtros+
    '<div class="fte-contagem"><h2>'+contagem+'</h2><p>Os documentos do Ibama abrem em outra guia.</p></div>'+
    resultado+'<footer>'+ftes.length+' fichas no índice · '+fonte+'</footer></div>');
}
