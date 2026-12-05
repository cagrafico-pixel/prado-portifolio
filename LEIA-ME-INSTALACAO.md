# Migração do Prado Design Studio

**Para Marcus Masson, responsável pela hospedagem de Cleomar Prado**

Marcus, este pacote reúne o site e o painel na versão 8, publicada em 3 de dezembro de 2026. Faça primeiro a instalação em homologação. Antes de apontar o domínio, confira com o Cleomar se a capa, a sequência das peças e os contatos correspondem ao portfólio que ele deseja colocar no ar.

No painel, selecione **Projeto em destaque** e confira as opções de definir capa e remover peças individuais. O comando **Apagar galeria** aparece nas demais galerias. Para conferir uma nova capa na Home, clique em **Publicar alterações** e recarregue a página.

Pacote de instalação do portfólio e do painel administrativo. A pasta inteira é uma aplicação Node.js. Instale-a fora de uma raiz que sirva arquivos diretamente (como public_html) e encaminhe o domínio ao processo da aplicação. Somente as rotas definidas pelo servidor devem ficar acessíveis.

## Requisitos da hospedagem

- Node.js 24 com o módulo nativo node:sqlite e permissão para manter um processo web em execução.
- Diretório persistente com permissão de escrita para o usuário da aplicação.
- HTTPS no domínio e proxy reverso ou gerenciador de aplicações Node da hospedagem. A aplicação atende na raiz do domínio.
- Limite de corpo das requisições no proxy de pelo menos 50 MiB. O painel aceita vídeos MP4/H.264 até 48 MiB e Full HD, e imagens até 16 MiB.

## Instalação

1. Guarde uma cópia do site atual antes de mudar o domínio. Extraia a pasta Prado-Portfolio em um diretório de aplicação, por exemplo /srv/prado.
2. No painel da hospedagem, selecione Node.js 24, configure essa pasta como diretório de trabalho e start.mjs como arquivo de entrada. Não há pacotes externos para instalar nem etapa de compilação.
3. Defina PUBLIC_ORIGIN com a origem HTTPS exata usada pelo visitante, por exemplo https://pradodsgn.com.br. Se adotar www, use essa forma na variável e redirecione a outra para ela. Use PORT conforme o provedor. O padrão é 3000. HOST é 127.0.0.1 por padrão. Em contêiner que exige escuta externa, configure HOST=0.0.0.0.
4. Configure PRADO_DATA_DIR como caminho absoluto persistente fora do diretório público, por exemplo /var/lib/prado. Dê permissão de escrita ao processo. Na primeira inicialização, a aplicação importa data/portfolio-import.json automaticamente. Inicializações seguintes usam o banco já existente.
5. Inicie a aplicação pelo gerenciador da hospedagem ou por um supervisor de processos com reinício automático. Ative HTTPS e encaminhe todas as rotas do domínio ao processo Node, incluindo /admin, /api, /img, /media e /videos. Preserve o cabeçalho Origin e requisições de intervalo (Range).
6. Durante a homologação, restrinja o acesso à equipe. Entre em /admin com o usuário admin e a senha inicial 1234. Em Acesso → Trocar senha, defina a senha definitiva antes de liberar o site ao público. Em uma instalação nova, combine a entrega da nova senha diretamente com o Cleomar por um canal privado. Senhas alteradas e sessões da hospedagem anterior não são transferidas.
7. Confira a Home, o destaque, o e-mail do rodapé e as galerias no computador e no celular. No painel, crie uma galeria de teste, envie uma imagem e publique. Reinicie a aplicação, confira a persistência e apague a galeria de teste antes da virada.

Exemplo de inicialização no terminal, após criar o diretório de dados com as permissões adequadas:

```sh
cd /srv/prado
PUBLIC_ORIGIN=https://pradodsgn.com.br PRADO_DATA_DIR=/var/lib/prado PORT=3000 node start.mjs
```

## Conteúdo

| Caminho | Função |
| --- | --- |
| public/ | Home, estilos, JavaScript e imagens otimizadas do acervo |
| server/ | Login, editor, API, validação de uploads e adaptador SQLite |
| data/portfolio-import.json | Cópia do conteúdo publicado em 03/12/2026, incluindo textos, tema, contatos, capas e ordem das galerias |
| start.mjs | Servidor HTTP e importação inicial dos dados |
| package.json | Requisito de versão e comando npm start |

O arquivo data/portfolio-import.json registra o acervo exportado. As mídias locais acompanham o pacote. Vídeos incorporados do YouTube e outros links externos continuam dependendo do endereço de origem.

## Atualizações e backup

Faça backup do diretório PRADO_DATA_DIR antes de qualquer atualização. Para uma cópia simples e consistente, pare o processo, copie o diretório inteiro (incluindo arquivos auxiliares do SQLite, quando presentes) e volte a iniciar. Esse diretório guarda edições, credenciais e uploads. Para restaurar, pare a aplicação, restaure a cópia e inicie com a mesma variável PRADO_DATA_DIR. Preserve também os arquivos de aplicação e a pasta public/img.

Se o painel mostrar “Origem inválida”, confira se PUBLIC_ORIGIN coincide com o endereço HTTPS aberto no navegador. Se um vídeo for recusado antes de chegar ao painel, confira o limite de upload do proxy. Planos que aceitam apenas PHP ou arquivos estáticos precisam de suporte a Node para executar esta edição.
