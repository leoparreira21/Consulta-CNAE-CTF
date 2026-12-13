async function buscarEmpresa(numero) {
  const digito = base => {
    let peso = 2, soma = 0;
    for (let i=base.length-1; i>=0; i--) {
      soma += (base.charCodeAt(i)-48)*peso;
      peso = peso===9?2:peso+1;
    }
    return String(soma%11<2?0:11-soma%11);
  };
  if (!/^[A-Z0-9]{12}\d{2}$/.test(numero) || /^(.)\1+$/.test(numero) ||
      numero.slice(-2)!==digito(numero.slice(0,12))+digito(numero.slice(0,13))) return invalid('CNPJ inválido. Confira os dígitos.');
  const normalizar = valor => {
    if (!/^\d{1,7}$/.test(String(valor)) || Number(valor)===0) throw Error();
    return String(valor).padStart(7,'0');
  };
  const fontes = [
    {nome:'BrasilAPI', url:'https://brasilapi.com.br/api/cnpj/v1/', ler:d=>({
      numero:d.cnpj,nome:d.razao_social,principal:d.cnae_fiscal,
      secundarios:d.cnaes_secundarios.filter(s=>s.codigo!==0).map(s=>s.codigo)})},
    {nome:'CNPJ.ws', url:'https://publica.cnpj.ws/cnpj/', ler:d=>({
      numero:d.estabelecimento.cnpj,nome:d.razao_social,principal:d.estabelecimento.atividade_principal.id,
      secundarios:d.estabelecimento.atividades_secundarias.map(s=>s.id)})}
  ];
  let ausentes=0;
  for(const fonte of fontes) {
    try {
      const r=await fetch(fonte.url+numero,{signal:AbortSignal.timeout(8000),headers:{Accept:'application/json'}});
      if(r.status===404) ausentes++;
      if(!r.ok) continue;
      const d=fonte.ler(await r.json());
      if(d.numero!==numero) continue;
      return json({nome:d.nome,fonte:fonte.nome,principal:normalizar(d.principal),secundarios:[...new Set(d.secundarios.map(normalizar))]});
    } catch { continue; }
  }
  if (ausentes===fontes.length) return json({mensagem:'CNPJ não localizado. Confira o número ou use o cartão.'},404);
  return json({mensagem:'Consulta por número indisponível. Cole o texto do cartão ou use o PDF.'},503);
}
