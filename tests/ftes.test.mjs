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
  assert.equal(f.versao, '1.5');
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
