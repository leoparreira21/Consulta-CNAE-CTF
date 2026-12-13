const source = {
  classificacao: 'CNAE-Subclasses 2.3',
  publicada_em: snapshot.data,
  estrutura: 'https://concla.ibge.gov.br/images/concla/documentacao/CNAE_Subclasses_2_3_Estrutura_Detalhada.xlsx',
  estrutura_complementar: 'https://www.ibge.gov.br/biblioteca/visualizacao/livros/liv101721.pdf#page=97',
  atividades_e_notas: 'https://servicodados.ibge.gov.br/api/v2/cnae/subclasses',
  concla: 'https://concla.ibge.gov.br/busca-online-cnae.html',
};

const hierarchy = ['secao', 'divisao', 'grupo', 'classe'];
const formatCode = (code) => code.replace(/^(\d{4})(\d)(\d{2})$/, '$1-$2/$3');
const fold = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const codeInput = /^\d[\d.\/\-\s]*$/;

const index = Object.entries(snapshot.entries)
  .sort(([left], [right]) => left.localeCompare(right))
  .map(([code, [name, , descriptors]]) => ({
    code,
    name: fold(name),
    descriptors: descriptors.map(fold),
  }));

function classifyNotes(notes) {
  const result = { inclui: [], inclui_tambem: [], exclui: [], observacoes: [] };
  for (const note of notes) {
    const marker = note.match(/^Esta subclasse\s+(NÃO compreende|compreende ainda|compreende)\b[\s:–-]*/i);
    const key = marker
      ? { 'não compreende': 'exclui', 'compreende ainda': 'inclui_tambem', compreende: 'inclui' }[marker[1].toLowerCase()]
      : 'observacoes';
    const paragraphs = (marker ? note.slice(marker[0].length) : note)
      .split(/\r?\n\s*(?=[-–]\s)/)
      .map(line => line.trim().replace(/^[-–]\s+/, '').replace(/\s+/g, ' '))
      .filter(Boolean);
    result[key].push(...paragraphs);
  }
  return result;
}

function summary(code) {
  const [title, , descriptors] = snapshot.entries[code];
  return { codigo: code, codigo_formatado: formatCode(code), denominacao: title, total_descritores: descriptors.length };
}

function detail(code) {
  const [, lineage, descriptors, notes] = snapshot.entries[code];
  return {
    ...summary(code),
    fichas_ibama: relacionadas(code),
    hierarquia: Object.fromEntries(hierarchy.map((level, i) => [
      level, { codigo: lineage[i], denominacao: snapshot.levels[level][lineage[i]] },
    ])),
    descritores: descriptors,
    notas: classifyNotes(notes),
    notas_originais: notes,
    fonte: { ...source, ficha: source.concla + '?view=subclasse&subclasse=' + code },
  };
}

function search(query, section, page, limit) {
  const byCode = codeInput.test(query);
  const prefix = query.replace(/\D/g, '');
  const words = fold(query).split(/\s+/).filter(Boolean);
  const matches = [];
  for (const entry of index) {
    if (section && snapshot.entries[entry.code][1][0] !== section) continue;
    if (byCode) {
      if (entry.code.startsWith(prefix)) matches.push({ code: entry.code, rank: 0 });
      continue;
    }
    if (words.every(word => entry.name.includes(word))) {
      matches.push({ code: entry.code, rank: entry.name.startsWith(words.join(' ')) ? 0 : 1 });
      continue;
    }
    const descriptorIndex = entry.descriptors.findIndex(descriptor => words.every(word => descriptor.includes(word)));
    if (descriptorIndex >= 0) {
      matches.push({ code: entry.code, rank: 2, match: snapshot.entries[entry.code][2][descriptorIndex] });
    }
  }
  matches.sort((a, b) => a.rank - b.rank);
  return {
    total: matches.length,
    pagina: page,
    limite: limit,
    resultados: matches.slice((page - 1) * limit, page * limit).map(({ code, match }) => ({
      ...summary(code), ...(match && { descritor_encontrado: match }),
    })),
  };
}

const json = (body, status = 200) => Response.json(body, {
  status,
  headers: { 'Cache-Control': status === 200 ? 'private, max-age=300' : 'no-store', 'X-Content-Type-Options': 'nosniff' },
});
const invalid = (message) => json({ erro: 'parametro_invalido', mensagem: message }, 400);
const asset = (body, type) => new Response(body, {
  headers: {
    'Content-Type': type + '; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'",
  },
});

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return Response.json({ erro: 'metodo_nao_permitido' }, { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    let response;
    if (path === '/') response = asset(html, 'text/html');
    else if (path.startsWith('/ftes') || path.startsWith('/api/v1/ftes') || /^\/api\/v1\/cnae\/\d{7}\/ftes$/.test(path)) response = rotaFte(url);
    else if (path === '/floresta.jpg') response = new Response(Uint8Array.from(atob(forestPhoto), char => char.charCodeAt(0)), {headers: {'Content-Type':'image/jpeg','Cache-Control':'public, max-age=86400'}});
    else if (Object.hasOwn(ocrScripts,path)) response = new Response(ocrScripts[path],{headers:{
      'Content-Type':'application/javascript', 'Content-Security-Policy':"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'", 'Cache-Control':'public, max-age=86400'}});
    else if (Object.hasOwn(ocrBinary,path)) {
      const bytes=Uint8Array.from(atob(ocrBinary[path]),c=>c.charCodeAt(0));
      const core=path.endsWith('core.js');
      const body=core?new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')):bytes;
      response=new Response(body,{headers:{'Content-Type':core?'application/javascript':'application/octet-stream','Cache-Control':'public, max-age=86400'}});
    }
    else if (path === '/cartao.js') response = asset(cartaoJS,'text/javascript');
    else if (Object.hasOwn(pdfAssets,path)) response = asset(pdfAssets[path],'text/javascript');
    else if (path.startsWith('/api/v1/empresa/')) response = await buscarEmpresa(path.slice('/api/v1/empresa/'.length));
    else if (path === '/multiplos') response = multiPage(url.searchParams);
    else if (path === '/site.css') response = asset(css, 'text/css');
    else if (path === '/app.js') response = asset(app, 'text/javascript');
    else if (path === '/api/v1/meta') response = json({
      ...source,
      total_subclasses: index.length,
      total_descritores: Object.values(snapshot.entries).reduce((sum, entry) => sum + entry[2].length, 0),
      secoes: snapshot.levels.secao,
    });
    else if (path === '/api/v1/cnae') {
      const q = (url.searchParams.get('q') ?? '').trim();
      const section = (url.searchParams.get('secao') ?? '').toUpperCase();
      const page = Number(url.searchParams.get('pagina') ?? 1);
      const limit = Number(url.searchParams.get('limite') ?? 20);
      if (q.length > 100 || (codeInput.test(q) && q.replace(/\D/g, '').length > 7)) {
        response = invalid('Use até 100 caracteres ou um código de até sete dígitos.');
      } else if (section && !Object.hasOwn(snapshot.levels.secao, section)) {
        response = invalid('Informe uma seção válida da CNAE.');
      } else if (!Number.isInteger(page) || page < 1 || page > 2000 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
        response = invalid('Use pagina de 1 a 2000 e limite de 1 a 100.');
      } else response = json(search(q, section, page, limit));
    } else if (path.startsWith('/api/v1/cnae/')) {
      const raw = path.slice('/api/v1/cnae/'.length).replace(/%20/g, ' ').replace(/%2f/gi, '/');
      const code = raw.replace(/\D/g, '');
      if (!codeInput.test(raw) || code.length !== 7 || raw.length > 20) {
        response = invalid('Informe uma subclasse com sete dígitos.');
      } else if (!Object.hasOwn(snapshot.entries, code)) {
        response = json({ erro: 'cnae_nao_encontrado', mensagem: 'Subclasse ausente na CNAE 2.3.' }, 404);
      } else response = json(detail(code));
    } else response = json({ erro: 'rota_nao_encontrada' }, 404);
    return request.method === 'HEAD' ? new Response(null, { status: response.status, headers: response.headers }) : response;
  },
};
