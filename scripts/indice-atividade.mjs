// Os deslocamentos apontam para os trechos do mesmo snapshot de FTEs utilizado no build.
export function indiceAtividade(entries, fichas) {
  const ignorar = new Set('atividades atividade servicos servico comercio varejista atacadista fabricacao producao produtos artigos outras outros especificados especificadas anteriormente especializado especializada exceto equipamentos maquinas partes pecas diversos diversas geral gestao relacionados relacionadas prestacao instalacao exploracao para pela pelo como sobre entre proprio propria terceiros qualquer tambem inclui inclusive realizado realizada outro tipo tipos'.split(' '));
  function tokens(s) {
    return [...new Set((s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().match(/[a-z]{4,}/g)||[]).filter(t=>!ignorar.has(t)))];
  }
  const docs=[], postings=new Map();
  for (const [fi,f] of fichas.entries()) for (const [tipo,linhas] of Object.entries(f.trechos)) {
    for (const [i,linha] of linhas.entries()) {
      const termos=tokens(linha);
      const id=docs.push({fi,tipo,i,termos:new Set(termos)})-1;
      for (const t of termos) {
        if(!postings.has(t)) postings.set(t,[]);
        postings.get(t).push(id);
      }
    }
  }
  const index={};
  for(const [code,[name,,descritores]] of Object.entries(entries)) {
    const best=new Map();
    for (const [di,frase] of [name,...descritores].entries()) {
      const terms=tokens(frase.split(/\bexceto\b/i)[0]);
      if(terms.length<2) continue;
      for(const t of terms) {
        const ids=postings.get(t)||[];
        if(ids.length>docs.length*.04) continue;
        for(const id of ids) {
          const {fi,tipo,i,termos}=docs[id];
          const hits=terms.filter(v=>termos.has(v));
          if(hits.length<2 || hits.length/terms.length<.65 || !termos.has(terms[1])) continue;
          if(tipo==='Condição' && hits.length!==terms.length) continue;
          const score=hits.length/terms.length+hits.reduce((a,k)=>a+Math.log(docs.length/postings.get(k).length),0)/8;
          if(score>(best.get(fi)?.score||0)) best.set(fi,{fi,tipo,i,di,score});
        }
      }
    }
    index[code]=[...best.values()].sort((a,b)=>b.score-a.score).slice(0,5);
  }
  return index;
}
