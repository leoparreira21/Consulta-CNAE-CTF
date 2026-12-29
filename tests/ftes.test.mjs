import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import worker from '../dist/server/index.js';

const base = 'https://teste.example';
async function api(path) {
  const res = await worker.fetch(new Request(base+path));
  assert.equal(res.status, 200);
  return res.json();
}

test('FTE oficial 18-1 conserva PF, PJ e notas', async () => {
  const f = await api('/api/v1/ftes/18-1');
  assert.equal(f.versao, '1.6');
  assert.equal(f.disponibilizacao, '28/12/2026');
  assert.equal(f.historico[0].versao, '1.5');
  assert.equal(f.historico[0].situacao, 'substituida');
  assert.equal(f.anexo_i.pj, 'Sim');
  assert.equal(f.pj, 'Sim (1)');
  assert.equal(f.pf, 'Sim (2)(3)');
  assert.match(f.sei, /^https:\/\/sei\.ibama\.gov\.br\//);
});

test('18-1 aparece primeiro com PJ, PF e sem filtro', async () => {
  for (const filter of ['', '&pessoa=pj', '&pessoa=pf']) {
    const r = await api('/api/v1/ftes?q=18-1'+filter);
    assert.equal(r.itens[0].codigo, '18-1');
  }
  const r = await api('/api/v1/ftes?q=18%20%E2%80%93%201&pessoa=pj&limite=1');
  assert.equal(r.itens[0].codigo, '18-1');
});

test('a página de consulta mostra a ficha no filtro PJ', async () => {
  const r = await worker.fetch(new Request(base+'/ftes?q=18-1&pessoa=pj'));
  assert.equal(r.status, 200);
  assert.match(await r.text(), /<span class="fte-codigo">18-1<\/span>/);
});

test('prioridade exata independe da ordem e não inclui negativos ou ignorados', async () => {
  const src = await readFile(new URL('../src/ftes.js', import.meta.url),'utf8');
  const make = (codigo, pj) => ({codigo, pj, categoria:'18', atividade:'Teste', trechos:{}, sei:'https://example.test'});
  const context = {
    ftes:[make('18-10','Sim'),make('18-13',undefined),make('18-14','Não'),make('18-1','Sim (1)')],
    fold:s=>s.toLowerCase(), json:x=>x, url:new URL(base+'/api/v1/ftes?q=18-1&pessoa=pj&limite=1'),
  };
  const r = vm.runInNewContext(src+'\nrotaFte(url)',context);
  assert.equal(r.total,2);
  assert.equal(r.itens[0].codigo,'18-1');
});


test('Anexo I inclui exatamente 175 atividades, histórico não entra no índice padrão', async () => {
  const current = await api('/api/v1/ftes?limite=100');
  assert.equal(current.total,175);
  assert.ok(current.itens.every(f=>f.situacao==='vigente'));
  const second = await api('/api/v1/ftes?limite=100&pagina=2');
  const all=[...current.itens,...second.itens];
  assert.equal(new Set(all.map(f=>f.codigo)).size,175);
  const anexo=JSON.parse(await readFile(new URL('../data/fte-anexo-i.json',import.meta.url),'utf8'));
  assert.deepEqual(all.map(f=>f.codigo).sort(),Object.keys(anexo).sort());
  assert.deepEqual(all.filter(f=>f.documento==='pendente').map(f=>f.codigo).sort(),['21-32','21-79']);
  const hist=await api('/api/v1/ftes?historico=1&limite=100');
  assert.equal(hist.total,206);
});

test('31 códigos extintos: histórico explícito, destinos e datas auditáveis', async () => {
  const transitions=await api('/api/v1/ftes/transicoes');
  assert.equal(Object.keys(transitions.codigos_extintos).length,31);
  assert.equal(Object.values(transitions.codigos_extintos).filter(Boolean).length,27);
  for(const [code,dest] of Object.entries(transitions.codigos_extintos)){
    const f=await api('/api/v1/ftes/'+code);
    assert.equal(f.situacao,dest?'incorporada':'revogada');
    assert.equal(f.sucessor??null,dest);
    assert.equal(f.alterado_em,'2026-12-28');
    assert.match(f.sei,/^https:\/\/sei\.ibama\.gov\.br\//);
    if(dest) assert.equal((await api('/api/v1/ftes/'+dest)).situacao,'vigente');
  }
  assert.equal((await api('/api/v1/ftes?q=17-63')).itens[0].codigo,'17-63');
  assert.equal((await api('/api/v1/ftes?q=17-63')).itens[1].codigo,'17-61');
  const p=await worker.fetch(new Request(base+'/ftes/17-63'));
  assert.equal(p.status,200);
  const html=await p.text();
  assert.match(html,/Código incorporado em 17-61 desde 28\/12\/2026/);
  assert.match(html,/documento histórico/);
  const revoked=await worker.fetch(new Request(base+'/ftes?q=21-27'));
  assert.match(await revoked.text(),/Código revogado sem incorporação/);
});

test('12 novas FTEs e 18-83 recuperada, origens e versões confirmadas', async () => {
  for(let i=80;i<=91;i++){
    const f=await api('/api/v1/ftes/21-'+i);
    assert.equal(f.versao,'1.0');
    assert.equal(f.documento,'confirmado');
    assert.equal(f.disponibilizacao,'28/12/2026');
    assert.match(f.nota_versionamento,/^https:\/\/sei\.ibama\.gov\.br\//);
  }
  const f=await api('/api/v1/ftes/18-83');
  assert.equal(f.versao,'1.6');
  assert.equal(f.disponibilizacao,'29/12/2026');
  assert.equal(f.documento,'confirmado');
});

test('FTE 17-61 separa destinação de pneus de pontos de coleta e outras atividades', async () => {
  const f=await api('/api/v1/ftes/17-61');
  assert.equal(f.atividade,'Disposição de resíduos especiais');
  assert.equal(f.versao,'1.5');
  assert.equal(f.historico[0].versao,'1.4');
  assert.ok(f.outras_atividades.some(t=>/pneus inservíveis/.test(t)&&/17 – 57/.test(t)));
  const q=await api('/api/v1/ftes?q=pneus%20inserviveis&categoria=17&pessoa=pj');
  const hit=q.itens.find(f=>f.codigo==='17-61');
  assert.ok(hit.trechos.some(t=>t.tipo==='Inclusão'&&/destinação final de pneus inservíveis/.test(t.trecho)));
  assert.ok(hit.trechos.some(t=>t.tipo==='Exclusão'&&/ponto de coleta de pneus inservíveis/.test(t.trecho)));
  assert.ok(!q.itens.some(f=>['17-63','17-64'].includes(f.codigo)));
});

test('Anexo I controla PF/PJ quando a ficha diverge ou omite; literal fica visível', async () => {
  const f=await api('/api/v1/ftes/20-23');
  assert.equal(f.pf,'Sim');
  assert.equal(f.anexo_i.pf,'Não');
  assert.deepEqual(f.divergencias_pessoa,[{campo:'pf',fte:'Sim',anexo:'Não'}]);
  const pf=await api('/api/v1/ftes?q=20-23&pessoa=pf');
  assert.ok(!pf.itens.some(f=>f.codigo==='20-23'));
  const pj=await api('/api/v1/ftes?q=20-23&pessoa=pj');
  assert.equal(pj.itens[0].codigo,'20-23');
  const textile=await api('/api/v1/ftes/11-1');
  assert.equal(textile.pf,undefined);
  assert.equal(textile.anexo_i.pf,'Não');
  const p=await worker.fetch(new Request(base+'/ftes?q=20-23'));
  assert.match(await p.text(),/Confira o tipo de pessoa no Anexo I vigente/);
  const nociva=await api('/api/v1/ftes/21-59');
  assert.match(nociva.anexo_i.titulo,/nociva/);
});

test('Pendências antigas: não apresentam documento SEI como confirmado', async () => {
  for(const codigo of ['21-32','21-79']){
    const f=await api('/api/v1/ftes/'+codigo);
    assert.equal(f.documento,'pendente');
    assert.equal(f.sei,undefined);
    assert.match(f.anexo_i.fonte,/Retificacao_e_IN_23_2025.pdf#page=/);
    const p=await worker.fetch(new Request(base+'/ftes/'+codigo));
    assert.match(await p.text(),/ficha técnica não foi confirmada/);
  }
});

test('CNAE não referencia códigos extintos ou documentos pendentes', async () => {
  const transitions=await api('/api/v1/ftes/transicoes');
  const retired=Object.keys(transitions.codigos_extintos);
  for(const c of ['3702900','8122200','4930203','3839499','2212900']){
    const r=await worker.fetch(new Request(base+'/api/v1/cnae/'+c+'/ftes'));
    if(r.status===404)continue;
    for(const f of await r.json()) assert.ok(!retired.includes(f.codigo)&&!['21-32','21-79'].includes(f.codigo));
  }
});

test('18-1 pesquisa atual usa novo texto de óleo e resíduos perigosos', async () => {
  const r=await api('/api/v1/ftes?q=oleo%20lubrificante%20usado&categoria=18&pessoa=pj');
  const f=r.itens.find(f=>f.codigo==='18-1');
  assert.ok(f.trechos.some(t=>t.tipo==='Inclusão'&&/óleo lubrificante usado/.test(t.trecho)));
  assert.ok(!r.itens.some(f=>f.codigo==='18-14'));
});
