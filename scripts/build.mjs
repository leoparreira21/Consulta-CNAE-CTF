import { indiceAtividade } from './indice-atividade.mjs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const contents = await Promise.all(
  ['site.html', 'site.css', 'app.js', 'worker.js'].map(file => readFile(new URL('../src/' + file, import.meta.url), 'utf8')),
);
const [html, css, app, worker] = contents;
const snapshot = await readFile(new URL('../data/snapshot.json', import.meta.url), 'utf8');
const fichas = await readFile(new URL('../data/ftes.json', import.meta.url),'utf8');
const sugestoes = indiceAtividade(JSON.parse(snapshot).entries, JSON.parse(fichas));
const output = new URL('../dist/server/', import.meta.url);
await mkdir(output, { recursive: true });
await writeFile(new URL('index.js', output), [
  'const html = ' + JSON.stringify(html) + ';',
  'const css = ' + JSON.stringify(css) + ';',
  'const app = ' + JSON.stringify(app) + ';',
  'const forestPhoto = ' + JSON.stringify(await readFile(new URL('../src/floresta.jpg', import.meta.url), 'base64')) + ';',
  'const snapshot = ' + snapshot.trim() + ';',
  'const pendencias = ' + await readFile(new URL('../data/fte-pendencias.json', import.meta.url),'utf8') + ';',
  'const ftes = ' + fichas + ';',
  'const fteHistorico = ' + await readFile(new URL('../data/fte-historico.json', import.meta.url),'utf8') + ';',
  'const fteTransicoes = ' + await readFile(new URL('../data/fte-transicoes.json', import.meta.url),'utf8') + ';',
  'const fteAnexo = ' + await readFile(new URL('../data/fte-anexo-i.json', import.meta.url),'utf8') + ';',
  'const sugestoesFte = '+ JSON.stringify(sugestoes) + ';',
  await readFile(new URL('../src/ftes.js',import.meta.url),'utf8'),
  await readFile(new URL('../src/multiplos.js',import.meta.url),'utf8'),
  'const ocrScripts = '+JSON.stringify(Object.fromEntries(await Promise.all(['tesseract.esm.min.js','worker.min.js'].map(async file=>['/ocr/'+file,await readFile(new URL('../src/ocr/'+file,import.meta.url),'utf8')]))))+';',
  'const ocrBinary = '+JSON.stringify(Object.fromEntries(await Promise.all(['core.js.gz','por.traineddata.gz'].map(async file=>['/ocr/'+file.replace('core.js.gz','core.js'),await readFile(new URL('../src/ocr/'+file,import.meta.url),'base64')]))))+';',
  'const cartaoJS = '+JSON.stringify(await readFile(new URL('../src/cartao.js',import.meta.url),'utf8'))+';',
  'const pdfAssets = '+JSON.stringify(Object.fromEntries(await Promise.all(['pdf.min.mjs','pdf.worker.min.mjs'].map(async file=>['/'+file,await readFile(new URL('../src/pdfjs/'+file,import.meta.url),'utf8')]))))+';',
  await readFile(new URL('../src/empresa.js',import.meta.url),'utf8'),
  worker,
].join('\n'));
