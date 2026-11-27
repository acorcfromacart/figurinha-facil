# Figurinha Fácil

Editor web em português para recortar e compartilhar vídeos quadrados de 1 a 10 segundos. A edição e a exportação acontecem no navegador. O site não envia os vídeos para um servidor.

## Como usar

1. Abra o [Figurinha Fácil](https://acorcfromacart.github.io/figurinha-facil/) e selecione um MP4 ou MOV.
2. Ajuste início, fim, zoom, posição, texto ou emoji e a opção de áudio. Use **Reproduzir trecho** para conferir o resultado.
3. Toque em **Exportar MP4**. Use **Compartilhar vídeo** quando o navegador oferecer compartilhamento de arquivos, ou baixe o MP4 e anexe-o à conversa do WhatsApp.

O resultado é um vídeo H.264 em MP4 de 512 × 512, com áudio AAC quando habilitado e disponível na origem. O WhatsApp documenta a importação de figurinhas animadas em WebP por um app iOS nativo, sem um fluxo público documentado para importar figurinhas sonoras a partir de um site. [Documentação oficial do WhatsApp](https://github.com/WhatsApp/stickers/blob/main/iOS/README.md)

## Adicionar ao iPhone

No Safari, abra o site, toque em **Compartilhar**, escolha **Adicionar à Tela de Início** e toque em **Adicionar**. Se aparecer **Abrir como App da Web**, mantenha a opção ativada. A interface pode reabrir offline após seu primeiro carregamento. O modo alternativo de conversão precisa de internet para carregar o FFmpeg WebAssembly.

## Compatibilidade

A leitura da galeria depende dos codecs do navegador. Se o vídeo não abrir, selecione um MP4 com H.264 ou outro MOV. O editor aceita arquivos de até 500 MB. A conversão alternativa, usada quando a codificação nativa falha, aceita até 150 MB. Vídeos de alta resolução podem exigir mais tempo e memória.

O WebKit automatizado roda no Mac com perfil móvel. A galeria nativa, o menu de compartilhamento do iOS e a entrega ao WhatsApp exigem validação num iPhone físico.

## Desenvolvimento e testes

Use Node.js 24 ou superior e npm. Para os testes de mídia, instale também FFmpeg e FFprobe no PATH.

```sh
npm ci
npm run dev
npm run check
npm run lint
npm run build
npx playwright install chromium webkit
npm test
```

O workflow GitHub Pages compila e publica a partir de `main`. A origem do Pages deve estar configurada como **GitHub Actions**.
