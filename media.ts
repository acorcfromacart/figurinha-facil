export interface Framing {
  zoom: number;
  x: number;
  y: number;
  caption: string;
}

export interface Clip extends Framing {
  start: number;
  end: number;
  audio: boolean;
}

export type ExportFormat = 'webp' | 'mp4';
export const STICKER_SECONDS = 5;
export const STICKER_BYTES = 500_000;
export const SIZE = 512;
export const MAX_FILE = 500 * 1024 * 1024;
const WASM_MAX_FILE = 150 * 1024 * 1024;

export function cropSquare(width: number, height: number, { zoom, x, y }: Framing) {
  const side = Math.min(width, height) / zoom;
  return { left: (width - side) * (x + 1) / 2, top: (height - side) * (y + 1) / 2, side };
}

export function paintCaption(ctx: CanvasRenderingContext2D, caption: string) {
  const value = caption.trim();
  if (!value) return;
  ctx.save();
  ctx.font = '800 42px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#101913';
  ctx.fillStyle = '#fff';
  ctx.strokeText(value, SIZE / 2, SIZE - 34, SIZE - 46);
  ctx.fillText(value, SIZE / 2, SIZE - 34, SIZE - 46);
  ctx.restore();
}

function squareCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  return canvas.getContext('2d')!;
}

async function nativeExport(file: File, clip: Clip, progress: (value: number) => void) {
  const media = await import('mediabunny');
  const input = new media.Input({ source: new media.BlobSource(file), formats: media.ALL_FORMATS });
  const output = new media.Output({ format: new media.Mp4OutputFormat(), target: new media.BufferTarget() });
  try {
    const video = await input.getPrimaryVideoTrack();
    const audio = clip.audio ? await input.getPrimaryAudioTrack() : null;
    if (!video) throw new Error('Vídeo sem imagem.');
    const square = cropSquare(await video.getDisplayWidth(), await video.getDisplayHeight(), clip);
    const ctx = clip.caption.trim() ? squareCanvas() : null;
    const conversion = await media.Conversion.init({
      input, output,
      trim: { start: clip.start, end: clip.end },
      video: track => track !== video ? { discard: true } : {
        codec: 'avc', bitrate: 1_900_000, frameRate: 30, width: SIZE, height: SIZE,
        fit: 'fill',
        crop: { left: Math.floor(square.left), top: Math.floor(square.top),
          width: Math.floor(square.side), height: Math.floor(square.side) },
        process: ctx ? sample => {
          sample.draw(ctx, 0, 0, SIZE, SIZE);
          paintCaption(ctx, clip.caption);
          return ctx.canvas;
        } : undefined,
      },
      audio: track => track === audio ? { codec: 'aac' } : { discard: true },
    });
    if (!conversion.isValid || conversion.discardedTracks.some(({ track }) => track === video || track === audio)) {
      throw new Error('Codificação indisponível.');
    }
    conversion.onProgress = progress;
    await conversion.execute();
    if (!output.target.buffer?.byteLength) throw new Error('Arquivo vazio.');
    return output.target.buffer;
  } finally {
    input.dispose();
  }
}

async function wasmExport(file: File, clip: Clip, progress: (value: number) => void, format: ExportFormat = 'mp4') {
  if (file.size > WASM_MAX_FILE) {
    throw new Error('Neste navegador, a conversão alternativa aceita até 150 MB. Escolha um arquivo menor.');
  }
  const [{ FFmpeg }, { default: coreURL }, { default: wasmURL }] = await Promise.all([
    import('@ffmpeg/ffmpeg'),
    import('./node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.js?url'),
    import('./node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.wasm?url'),
  ]);
  const ffmpeg = new FFmpeg();
  const duration = clip.end - clip.start;
  try {
    await ffmpeg.load({
      coreURL: new URL(coreURL, location.href).href,
      wasmURL: new URL(wasmURL, location.href).href,
    });
    await ffmpeg.writeFile('source', new Uint8Array(await file.arrayBuffer()));
    const side = 'min(iw,ih)/' + clip.zoom;
    const crop = `crop='${side}':'${side}':'(iw-ow)*${(clip.x + 1) / 2}':'(ih-oh)*${(clip.y + 1) / 2}',scale=512:512,setsar=1`;
    const args = ['-ss', String(clip.start), '-i', 'source'];
    const caption = !!clip.caption.trim();
    if (caption) {
      const ctx = squareCanvas();
      paintCaption(ctx, clip.caption);
      const image = await new Promise<Blob>((resolve, reject) =>
        ctx.canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Não foi possível gerar a legenda.'))));
      await ffmpeg.writeFile('caption.png', new Uint8Array(await image.arrayBuffer()));
      args.push('-i', 'caption.png');
    }
    const profiles = format === 'webp'
      ? [{ fps: 15, quality: 62 }, { fps: 12, quality: 45 }, { fps: 8, quality: 30 }, { fps: 5, quality: 15 }]
      : [{ fps: 30, quality: 23 }];
    const output = 'clip.' + format;
    for (const [index, { fps, quality }] of profiles.entries()) {
      const filters = caption
        ? ['-filter_complex', `[0:v:0]${crop},fps=${fps}[picture];[picture][1:v:0]overlay[v]`, '-map', '[v]']
        : ['-map', '0:v:0', '-vf', `${crop},fps=${fps}`];
      const codecs = format === 'webp'
        ? ['-an', '-c:v', 'libwebp_anim', '-quality', String(quality), '-compression_level', '4', '-loop', '0']
        : [...(clip.audio ? ['-map', '0:a:0?', '-c:a', 'aac', '-b:a', '128k'] : ['-an']),
          '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', String(quality), '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
      const onProgress = ({ time }: { time: number }) => {
        const fraction = Math.min(.99, Math.max(0, time / 1_000_000 / duration));
        progress((index + fraction) / profiles.length);
      };
      ffmpeg.on('progress', onProgress);
      const exit = await ffmpeg.exec([...args, ...filters, '-t', String(duration), ...codecs, output], 120_000);
      ffmpeg.off('progress', onProgress);
      if (exit !== 0) throw new Error('Conversão indisponível para este arquivo. Tente outro vídeo MP4 ou MOV.');
      const data = await ffmpeg.readFile(output);
      if (typeof data === 'string' || !data.byteLength) throw new Error('A conversão não gerou um arquivo.');
      if (format === 'mp4') return new Uint8Array(data).buffer;
      if (data.byteLength <= STICKER_BYTES) {
        if (!(data[20] & 2) || String.fromCharCode(...data.subarray(12, 16)) !== 'VP8X') {
          throw new Error('O trecho não gerou uma animação. Escolha uma parte do vídeo com movimento.');
        }
        return new Uint8Array(data).buffer;
      }
      await ffmpeg.deleteFile(output);
    }
    throw new Error('A figurinha ultrapassou 500 KB. Encurte o trecho e tente novamente.');
  } finally {
    ffmpeg.terminate();
  }
}

export async function exportClip(file: File, clip: Clip, progress: (value: number) => void, fallback: () => void) {
  let buffer: ArrayBuffer;
  try {
    buffer = await nativeExport(file, clip, progress);
  } catch {
    fallback();
    progress(0);
    buffer = await wasmExport(file, clip, progress);
  }
  return new File([buffer], 'figurinha-facil.mp4', { type: 'video/mp4' });
}


export async function exportSticker(file: File, clip: Clip, progress: (value: number) => void) {
  if (clip.end - clip.start > STICKER_SECONDS + 1e-6) throw new Error('Escolha até 5 segundos para a figurinha.');
  const buffer = await wasmExport(file, clip, progress, 'webp');
  return new File([buffer], 'figurinha-facil.webp', { type: 'image/webp' });
}
