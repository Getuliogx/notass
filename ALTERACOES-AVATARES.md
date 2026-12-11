# Alterações — fotos de perfil

- Removido o envio fixo `avatar: null` do listener StreamElements.
- Adicionada extração recursiva de URLs de avatar de campos comuns e objetos aninhados.
- Adicionada identificação da plataforma quando o payload fornece metadados explícitos.
- Renderização do widget passou a ler vários aliases de avatar e a tratar falha de carregamento.
- Backend passou a reconhecer mais variações como `profile_pic`, `profilePic`, `profileImage` e `avatar_url`.
- Cinefy: ampliada a captura dos campos de autor e avatar.
- Twitch: mantida a consulta à API Helix como alternativa quando o evento não envia avatar.
- Kick: mantido o Pusher legado e o webhook oficial com validação de assinatura; o webhook é necessário para obter de forma confiável `sender.profile_picture`.
