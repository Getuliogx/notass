# Notass — correção de fotos de perfil

Este pacote contém o backend atualizado e o JavaScript do widget StreamElements corrigido.

## Arquivos

- `server.js`: backend WebSocket, leitura do Cinefy, Twitch e Kick.
- `widget/js-avatar-corrigido.js`: código para substituir o JavaScript do widget no editor do StreamElements.
- `ALTERACOES-AVATARES.md`: resumo e limitações por plataforma.

## Instalação do backend

1. Substitua os arquivos do backend pelo conteúdo deste pacote.
2. Execute `npm install` e depois `npm start` (ou faça o redeploy no Render).
3. Mantenha as variáveis de ambiente já usadas pelo projeto.

## Instalação do widget StreamElements

1. Abra o Custom Widget no StreamElements.
2. Entre no editor de código e abra a aba **JS**.
3. Substitua o código antigo pelo conteúdo de `widget/js-avatar-corrigido.js`.
4. Salve o widget e atualize a fonte do navegador no OBS.

## Fotos reais por plataforma

- **Twitch:** quando o evento do StreamElements não traz foto, o backend consulta a API Helix pelo login do usuário.
- **Cinefy:** o widget e o backend agora reconhecem `profile_pic`, `profilePicture`, `avatar`, `profile_picture` e objetos/campos aninhados comuns. IDs de avatar do Cinefy são convertidos para a URL da CDN.
- **Kick:** o Pusher antigo não fornece a foto do remetente de forma confiável. Para receber a foto real, configure o webhook oficial `chat.message.sent` (versão `1`) apontando para `https://notass.onrender.com/kick/webhook` e defina `KICK_CHAT_SOURCE=webhook` no backend. O backend valida a assinatura com a chave pública atual da Kick antes de aceitar a mensagem.

**Importante:** a parte do Kick exige ativar/assinar o webhook no aplicativo de desenvolvedor da Kick. Sem isso, o modo Pusher legado continua funcionando para as notas, mas pode mostrar o avatar substituto porque o evento não contém a foto.

## Teste

Depois de publicar backend e widget, envie uma nota de teste em cada chat (`8` ou `!nota 8`). O avatar de cada voto é renderizado a partir da URL recebida; se a URL estiver vazia ou indisponível, o widget mostra o avatar substituto em vez de um ícone de imagem quebrada.
