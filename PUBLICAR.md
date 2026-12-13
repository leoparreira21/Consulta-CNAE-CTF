# Publicar o Consulta CNAE em sua própria conta

Esta cópia inclui o código da versão 306d6aa, os índices de consulta, as bibliotecas e o modelo de OCR. O comando de início foi acrescentado para hospedagem Node.js.

1. Instale o Node.js 24. Na pasta do projeto, execute `npm run build` e depois `npm start`. Abra http://localhost:3000. A variável PORT define a porta.
2. Crie um repositório privado no GitHub sob sua conta e envie o conteúdo desta pasta. O package.json deve ficar na raiz.
3. No Render, selecione New → Web Service, conecte esse repositório e selecione o runtime Node. Use `npm run build` como Build Command e `npm start` como Start Command. Escolha o plano e confirme a criação.
4. Abra o endereço HTTPS fornecido. Teste /, /ftes e /multiplos. Para usar domínio próprio, adicione-o em Settings → Custom Domains e configure os registros DNS indicados no painel.
5. Para atualizar as bases, siga o README, confira as pendências, salve os novos arquivos de data no seu repositório e publique a nova versão.

A busca por CNPJ consulta BrasilAPI e CNPJ.ws. As fichas oficiais abrem no SEI do Ibama. O OCR roda no navegador. A consulta aos índices locais e a análise de CNAEs usam os dados e o código incluídos no projeto. Os custos, domínio, permissões e futuras implantações ficam sob a conta que você escolher.
