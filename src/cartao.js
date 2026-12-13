const origem = document.querySelector('#origem');
const importador = document.querySelector('#importador');
const aviso = document.querySelector('#aviso-importacao');
const revisao = document.querySelector('.multi-form');
const campos = revisao.elements;
function trocarOrigem() {
  for (const painel of importador.querySelectorAll('[data-origem]')) {
    painel.hidden = painel.dataset.origem !== origem.value;
    const controle=painel.querySelector('input,textarea');
    if (controle) controle.disabled=painel.hidden;
  }
  aviso.textContent = '';
}
origem.addEventListener('change', trocarOrigem);
trocarOrigem();

function extrair(texto, suspeitos) {
  const normal = texto.normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().replace(/\s+/g,' ');
  const camposDoCartao = /(?:CODIGO E DESCRICAO (?:DA|DAS) )?ATIVIDADES? ECONOMICAS? (PRINCIPAL|SECUNDARIAS?)|(?:CODIGO E DESCRICAO DA )?NATUREZA JURIDICA|LOGRADOURO|NUMERO DE INSCRICAO/g;
  const partes = [...normal.matchAll(camposDoCartao)];
  const empresa = new Set(normal.match(/\b[A-Z\d]{2}\.[A-Z\d]{3}\.[A-Z\d]{3}\/[A-Z\d]{4}-\d{2}\b/g));
  if (empresa.size > 1) throw Error('O texto contém mais de um CNPJ. Use um cartão por consulta.');
  const principal = new Set(), secundarios = new Set();
  for (const [i, campo] of partes.entries()) {
    if (!campo[1]) continue;
    const trecho = normal.slice(campo.index+campo[0].length,partes[i+1]?.index);
    const codigos = trecho.match(/\b\d{2}\.?\d{2}-?\d[/-]?\d{2}\b/g) || [];
    for (const codigo of codigos) (campo[1]==='PRINCIPAL'?principal:secundarios).add(codigo.replace(/\D/g,''));
    if (suspeitos) {
      const candidatos=trecho.match(/(?<![A-Z0-9])[0-9OILSBZ]{2}\s*\.\s*[0-9OILSBZ]{1,2}\s*[-–—]\s*[0-9OILSBZ]\s*[-/–—]\s*[0-9OILSBZ]{1,2}(?![A-Z0-9])/g) || [];
      if (!codigos.length && !candidatos.length && !/NAO INFORMAD|DISPENSAD|INEXISTENTE/.test(trecho)) {
        suspeitos.push({codigo:'Campo ilegível',papel:campo[1]==='PRINCIPAL'?'Principal':'Secundário',motivo:'Confira no cartão se há códigos para acrescentar.'});
      }
      for(const bruto of candidatos) {
        if(!codigos.includes(bruto)) suspeitos.push({codigo:bruto,papel:campo[1]==='PRINCIPAL'?'Principal':'Secundário',motivo:'Leitura incompleta ou ambígua. Transcreva o código do cartão.'});
      }
    }
    if (!suspeitos && !codigos.length && !/NAO INFORMAD|DISPENSAD|INEXISTENTE/.test(trecho)) throw Error('Um campo de atividade ficou ilegível. Confira o cartão ou consulte pelo CNPJ.');
  }
  if ((!suspeitos && principal.size!==1) || principal.size>1 || !partes.some(x=>x[1]==='PRINCIPAL') || !partes.some(x=>x[1]?.startsWith('SECUNDARIA'))) throw Error('Não foi possível separar o principal e os secundários. Inclua os títulos dos dois campos no recorte ou consulte pelo CNPJ.');
  return {principal:[...principal][0]||'', secundarios:[...secundarios]};
}

const painelOCR = document.querySelector('#revisao-ocr');
function limparOCR() {
  painelOCR.replaceChildren();
  painelOCR.hidden=true;
}
function mostrarOCR(texto, linhas) {
  painelOCR.hidden=false;
  const titulo=document.createElement('h3');
  titulo.textContent='Conferência do cartão digitalizado';
  const nota=document.createElement('p');
  nota.textContent='Compare os códigos com o cartão. Corrija os campos abaixo e acrescente qualquer atividade que tenha ficado ilegível.';
  const lista=document.createElement('ul');
  for (const {codigo,papel,motivo} of linhas) {
    const li=document.createElement('li');
    const marca=document.createElement(motivo?'mark':'strong');
    marca.textContent=codigo;
    li.append(papel+' · ',marca,motivo?' · '+motivo:' · Leitura identificada');lista.append(li);
  }
  const detalhe=document.createElement('details'), resumo=document.createElement('summary'), bruto=document.createElement('pre');
  resumo.textContent='Ver texto reconhecido';bruto.textContent=texto;detalhe.append(resumo,bruto);
  const rotulo=document.createElement('label'), check=document.createElement('input');
  check.type='checkbox';check.required=true;
  rotulo.append(check,'Conferi o principal e todos os secundários com o cartão.');
  painelOCR.append(titulo,nota,lista,detalhe,rotulo);
}

async function iniciarOCR() {
  const {default:tess}=await import('/ocr/tesseract.esm.min.js');
  return tess.createWorker('por',1,{workerPath:'/ocr/worker.min.js',corePath:'/ocr/core.js',langPath:'/ocr',workerBlobURL:false});
}

async function lerCanvas(worker,canvas,confiancas) {
  const {data}=await worker.recognize(canvas,{}, {text:true,blocks:true});
  for (const block of data.blocks||[]) for (const par of block.paragraphs) for (const linha of par.lines) for (const word of linha.words) {
    const code=word.text.replace(/[^0-9]/g,'');
    if(code.length===7) confiancas.set(code,Math.min(confiancas.get(code)??100,word.confidence));
  }
  return data.text;
}

async function revisarLeitura(texto, confiancas) {
  let dados;
  const suspeitos=[];
  try {dados=extrair(texto,suspeitos);} catch(e) {mostrarOCR(texto,[]);throw e;}
  const linhas=await Promise.all([dados.principal,...dados.secundarios].map(async (codigo,i)=>{
    if(!codigo) return {codigo:'Não identificado',papel:'Principal',motivo:'Transcreva o código principal do cartão.'};
    let motivo='';
    const valor=confiancas.get(codigo);
    if(valor===undefined || valor<85) motivo='Conferir leitura dos dígitos';
    try {
      const r=await fetch('/api/v1/cnae/'+codigo);
      if(!r.ok) motivo=r.status===404?'Código ausente no índice CNAE':'Validação do código indisponível';
    } catch {motivo='Validação do código indisponível';}
    return {codigo,papel:i?'Secundário':'Principal',motivo};
  }));
  mostrarOCR(texto,[...linhas,...suspeitos]);
  return dados;
}

async function lerPDF(file) {
  if (!file) throw Error('Selecione o PDF do cartão.');
  const pdfjs = await import('/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc='/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,useSystemFonts:true}).promise;
  let worker;
  const textos=[], confiancas=new Map();
  async function reconhecer(pagina) {
    aviso.textContent='Reconhecendo página '+pagina.pageNumber+' de '+doc.numPages+'…';
    if (!worker) {
      worker=await iniciarOCR();
    }
    const view=pagina.getViewport({scale:1});
    const viewport=pagina.getViewport({scale:Math.min(3,2800/Math.max(view.height,view.width))});
    const canvas=document.createElement('canvas');
    canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    try {
      await pagina.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
      return await lerCanvas(worker,canvas,confiancas);
    } finally {canvas.width=canvas.height=0;}
  }
  try {
    for(let i=1;i<=doc.numPages;i++) {
      const pagina=await doc.getPage(i), conteudo=await pagina.getTextContent();
      const texto=conteudo.items.map(item=>item.str).join(' ');
      const ops=await pagina.getOperatorList();
      const imagemGrande=ops.fnArray.some((op,n)=>op===pdfjs.OPS.paintImageXObject && Math.max(...ops.argsArray[n].slice(1))>=700);
      textos.push(!texto.trim() || imagemGrande ? await reconhecer(pagina) : texto);
      pagina.cleanup();
    }
    if (!worker) {
      try {return extrair(textos.join(' '));} catch {
        for(let i=1;i<=doc.numPages;i++) textos[i-1]=await reconhecer(await doc.getPage(i));
      }
    }
    const texto=textos.join('\n');
    return await revisarLeitura(texto,confiancas);
  } finally {if(worker) await worker.terminate();await doc.destroy();}
}

let imagemColada;
document.addEventListener('paste', event => {
  const item=Array.from(event.clipboardData?.items || []).find(i=>i.kind==='file' && i.type.startsWith('image/'));
  const arquivo=item?.getAsFile();
  if (!arquivo || origem.disabled) return;
  event.preventDefault();
  imagemColada=arquivo;
  origem.value='imagem';
  trocarOrigem();
  importador.requestSubmit();
});

async function lerRecorte() {
  if (!imagemColada) throw Error('Copie a imagem do cartão e pressione Ctrl+V nesta página.');
  aviso.textContent='Reconhecendo os CNAEs do recorte…';
  const previa=document.querySelector('#previa-recorte');
  previa.hidden=true;
  const bitmap=await createImageBitmap(imagemColada);
  try {
    const escala=Math.min(2,3000/Math.max(bitmap.width,bitmap.height));
    previa.width=Math.max(1,Math.round(bitmap.width*escala));
    previa.height=Math.max(1,Math.round(bitmap.height*escala));
    const ctx=previa.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,previa.width,previa.height);
    ctx.drawImage(bitmap,0,0,previa.width,previa.height);
    previa.hidden=false;
  } finally {bitmap.close();}
  const worker=await iniciarOCR();
  try {
    const confiancas=new Map();
    const texto=await lerCanvas(worker,previa,confiancas);
    return await revisarLeitura(texto,confiancas);
  } finally {await worker.terminate();}
}

importador.addEventListener('submit', async event=>{
  event.preventDefault();
  const modo=origem.value;
  const botao=importador.querySelector('button');
  botao.disabled=true; origem.disabled=true;
  limparOCR();
  campos.principal.disabled=campos.secundarios.disabled=true;
  revisao.querySelector('button').disabled=true;
  aviso.textContent='Lendo cadastro…';
  try {
    let dados;
    if (modo==='cnpj') {
      const valor=importador.elements.numero.value.trim().replace(/[.\s/-]/g,'').toUpperCase();
      if(!/^[A-Z0-9]{12}\d{2}$/.test(valor)) throw Error('Confira os 14 caracteres do CNPJ.');
      const resposta=await fetch('/api/v1/empresa/'+valor);
      const body=await resposta.json();
      if(!resposta.ok) throw Error(body.mensagem || 'Consulta indisponível.');
      dados=body;
    } else if (modo==='imagem') {
      dados=await lerRecorte();
    } else {
      dados=modo==='pdf'?await lerPDF(importador.elements.arquivo.files[0]):extrair(importador.elements.texto.value);
    }
    campos.principal.value=dados.principal;
    campos.secundarios.value=dados.secundarios.filter(c=>c!==dados.principal).join(', ');
    aviso.textContent=(dados.nome?dados.nome+' · '+dados.fonte+'. ':'Cartão lido. ')+'Confira os códigos abaixo e selecione Consultar conjunto.';
  } catch(e) {
    campos.principal.value=''; campos.secundarios.value='';
    aviso.textContent=e.name==='InvalidPDFException'?'PDF inválido. Confira o arquivo ou consulte pelo CNPJ.':e.message;
  } finally {botao.disabled=false; origem.disabled=false;campos.principal.disabled=campos.secundarios.disabled=false;revisao.querySelector('button').disabled=false;campos.principal.focus();}
});
