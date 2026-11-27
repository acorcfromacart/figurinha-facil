import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowDownToLine, Clapperboard, Film, ImagePlus, LockKeyhole, Maximize, Moon, Pause, Play, Share, Sticker, Sun, Volume2 } from 'lucide-react';
import { cropSquare, exportClip, exportSticker, MAX_FILE, paintCaption, SIZE, STICKER_SECONDS, type Clip, type ExportFormat } from './media';
import './style.css';

const defaults: Clip = { start: 0, end: 10, zoom: 1, x: 0, y: 0, caption: '', audio: true };
const seconds = (value: number) => value.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 }) + ' s';
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function useObjectURL(file: File | null) {
  const [url, setURL] = useState('');
  useEffect(() => {
    if (!file) {
      setURL('');
      return;
    }
    const next = URL.createObjectURL(file);
    setURL(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}

function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'system');
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<File | null>(null);
  const [clip, setClip] = useState(defaults);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [fallback, setFallback] = useState(false);
  const [message, setMessage] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const resultPanel = useRef<HTMLElement>(null);
  const sourceURL = useObjectURL(file);
  const resultURL = useObjectURL(result);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('theme', theme);
  }, [theme]);

  useEffect(() => {
    if (resultURL) resultPanel.current?.focus();
  }, [resultURL]);

  useEffect(() => {
    const source = video.current;
    const ctx = canvas.current?.getContext('2d');
    if (!source || !ctx || duration < 1) return;
    let frame = 0;
    function update() {
      if (!ctx || !source) return;
      if (source.currentTime >= clip.end && !source.paused) {
        source.pause();
        source.currentTime = clip.start;
      }
      if (source.readyState >= 2 && source.videoWidth) {
        const { left, top, side } = cropSquare(source.videoWidth, source.videoHeight, clip);
        ctx.drawImage(source, left, top, side, side, 0, 0, SIZE, SIZE);
        paintCaption(ctx, clip.caption);
      }
      if (!source.paused) frame = requestAnimationFrame(update);
    }
    function redraw() {
      cancelAnimationFrame(frame);
      update();
    }
    const events = ['loadeddata', 'seeked', 'play', 'pause'];
    events.forEach(event => source.addEventListener(event, redraw));
    redraw();
    return () => {
      events.forEach(event => source.removeEventListener(event, redraw));
      cancelAnimationFrame(frame);
    };
  }, [sourceURL, duration, clip]);

  function select(next?: File) {
    if (!next || busy) return;
    setMessage('');
    if (next.size > MAX_FILE) {
      setMessage('Escolha um vídeo de até 500 MB.');
      return;
    }
    if (!next.type.startsWith('video/') && !/\.(mp4|mov|m4v|webm)$/i.test(next.name)) {
      setMessage('Selecione um vídeo, como MP4 ou MOV.');
      return;
    }
    video.current?.pause();
    setPlaying(false);
    setResult(null);
    setDuration(0);
    setClip(defaults);
    setFile(next);
  }

  function metadata(source: HTMLVideoElement) {
    if (!Number.isFinite(source.duration) || source.duration < 1 || !source.videoWidth) {
      setMessage('Escolha um vídeo com imagem e pelo menos 1 segundo de duração.');
      return;
    }
    setDuration(source.duration);
    setClip({ ...defaults, end: Math.min(10, source.duration) });
  }

  function edit(changes: Partial<Clip>, seek?: number) {
    setResult(null);
    setMessage('');
    setClip(current => ({ ...current, ...changes }));
    if (seek !== undefined && video.current) {
      video.current.pause();
      video.current.currentTime = seek;
    }
  }

  async function preview() {
    const source = video.current;
    if (!source) return;
    if (!source.paused) {
      source.pause();
      return;
    }
    source.currentTime = clip.start;
    try {
      await source.play();
    } catch {
      setMessage('Não foi possível reproduzir este vídeo no navegador.');
    }
  }

  async function generate(format: ExportFormat) {
    if (!file || busy) return;
    video.current?.pause();
    setMessage('');
    setResult(null);
    setProgress(0);
    setFallback(false);
    setBusy(true);
    try {
      const requested = await (format === 'webp'
        ? exportSticker(file, clip, setProgress)
        : exportClip(file, clip, setProgress, () => setFallback(true)));
      setResult(requested);
      if (navigator.userActivation?.isActive && navigator.canShare?.({ files: [requested] })) {
        await shareFile(requested);
      }
    } catch (error) {
      setMessage(error instanceof Error && /150 MB|500 KB|5 segundos|animação|Conversão indisponível/.test(error.message)
        ? error.message : 'Não foi possível exportar. Tente um trecho menor ou outro vídeo MP4 ou MOV.');
    } finally {
      setBusy(false);
    }
  }

  const isSticker = result?.type === 'image/webp';
  const canShare = !!(result && navigator.canShare?.({ files: [result] }));
  async function shareFile(file: File) {
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setMessage('O menu de compartilhamento não abriu. Tente compartilhar novamente ou baixe o arquivo.');
      }
    }
  }

  function toggleTheme() {
    const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    setTheme(dark ? 'light' : 'dark');
  }

  const ready = duration >= 1;
  return <div className="shell">
    <header className="top">
      <a className="brand" href="./"><span><Clapperboard size={20} /></span>Figurinha Fácil</a>
      <button className="icon-button" onClick={toggleTheme} aria-label="Alternar tema"><Sun className="sun" size={20} /><Moon className="moon" size={20} /></button>
    </header>
    <main>
      {!ready && <section className="welcome">
        <div className="intro">
          <h1>De vídeo a <em>reação.</em></h1>
          <p>Recorte um momento e exporte uma figurinha animada ou um vídeo com som.</p>
        </div>
        <section className="card upload" aria-label="Importar vídeo"
          onDragOver={event => { event.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={event => { event.preventDefault(); setDragOver(false); select(event.dataTransfer.files[0]); }}>
          <div className={dragOver ? 'drop active' : 'drop'}>
            <span className="upload-art"><Film size={40} strokeWidth={1.6} /><span><Play size={15} fill="currentColor" /></span></span>
            <h2>Adicione um vídeo</h2>
            <p>{file && !message ? 'Abrindo ' + file.name + '…' : 'MP4 ou MOV · até 500 MB'}</p>
            <button className="primary" onClick={() => picker.current?.click()}><ImagePlus size={20} /> Selecionar vídeo</button>
            <span className="drop-hint">ou solte o arquivo aqui</span>
          </div>
        </section>
        <div className="details">
          <span><LockKeyhole size={17} /> Processamento no seu dispositivo</span>
          <span><Maximize size={17} /> Figurinha até 5 s · vídeo até 10 s</span>
        </div>
      </section>}
      <input ref={picker} type="file" accept="video/*,.mov,.mp4,.m4v,.webm" hidden onChange={event => {
        select(event.currentTarget.files?.[0]);
        event.currentTarget.value = '';
      }} />
      {sourceURL && <video key={sourceURL} ref={video} src={sourceURL} className="source"
        preload="auto" playsInline muted={!clip.audio}
        onLoadedMetadata={event => metadata(event.currentTarget)}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => { setDuration(0); setMessage('Seu navegador não conseguiu abrir este vídeo. Experimente um MP4 com H.264 ou outro MOV.'); }} />}
      {ready && <section className="editor">
        <div className="editor-title">
          <div><h1>Editar vídeo</h1><p>{file?.name} · {seconds(duration)}</p></div>
          <button className="secondary" disabled={busy} onClick={() => picker.current?.click()}>Trocar vídeo</button>
        </div>
        <div className="editor-grid">
          <section className="card preview" aria-label="Prévia do trecho">
            <canvas ref={canvas} width={SIZE} height={SIZE} aria-label="Enquadramento quadrado do vídeo" />
            <button className="secondary wide" onClick={preview} disabled={busy}>
              {playing ? <Pause size={18} /> : <Play size={18} />} {playing ? 'Pausar' : 'Reproduzir trecho'}
            </button>
          </section>
          <fieldset className="card controls" disabled={busy}>
            <div className="control-title"><h2>Recorte</h2><output>{seconds(clip.end - clip.start)}</output></div>
            <Range label="Início" min={0} max={duration - 1}
              value={clip.start} display={seconds(clip.start)} change={value => edit({ start: value, end: clamp(clip.end, value + 1, Math.min(duration, value + 10)) }, value)} />
            <Range label="Fim" min={clip.start + 1} max={Math.min(duration, clip.start + 10)}
              value={clip.end} display={seconds(clip.end)} change={value => edit({ end: value }, Math.max(clip.start, value - .08))} />
            <div className="control-title"><h2>Enquadramento</h2><output>1:1</output></div>
            <Range label="Zoom" min={1} max={3} value={clip.zoom} display={clip.zoom.toFixed(2) + '×'} change={value => edit({ zoom: value })} />
            <div className="position">
              <Range label="Horizontal" min={-1} max={1} value={clip.x} change={value => edit({ x: value })} />
              <Range label="Vertical" min={-1} max={1} value={clip.y} change={value => edit({ y: value })} />
            </div>
            <label className="caption">Texto ou emoji<input type="text" maxLength={64} value={clip.caption}
              onChange={event => edit({ caption: event.target.value })} placeholder="Opcional" /></label>
            <label className="audio"><Volume2 size={21} /> Manter áudio original<input type="checkbox" checked={clip.audio}
              onChange={event => edit({ audio: event.target.checked })} /></label>
            <button className="primary wide" type="button" disabled={clip.end - clip.start > STICKER_SECONDS + 1e-6}
              onClick={() => generate('webp')}><Sticker size={19} /> Exportar figurinha WebP</button>
            {clip.end - clip.start > STICKER_SECONDS + 1e-6 &&
              <button className="secondary wide" type="button" onClick={() => edit({ end: clip.start + STICKER_SECONDS })}>Ajustar trecho para 5 s</button>}
            <p className="export-note">WebP sem som · requer um app de figurinhas para importar no WhatsApp.</p>
            <button className="secondary wide" type="button" onClick={() => generate('mp4')}><Clapperboard size={19} /> Exportar MP4</button>
          </fieldset>
        </div>
      </section>}
      {busy && <div className="card status" role="status">
        <span>{fallback ? 'Convertendo no modo de compatibilidade…' : 'Exportando vídeo…'}</span>
        <progress value={progress || undefined} max={1} aria-label="Progresso da exportação" />
      </div>}
      {resultURL && <section className="card result" tabIndex={-1} ref={resultPanel}>
        <h2>{isSticker ? 'Sua figurinha está pronta' : 'Seu vídeo está pronto'}</h2>
        {isSticker ? <img src={resultURL} alt="Prévia da figurinha animada" /> : <video src={resultURL} controls playsInline preload="metadata" />}
        <div className="result-actions">
          {canShare && result && <button className="primary" onClick={() => shareFile(result)}><Share size={18} /> {isSticker ? 'Compartilhar WebP' : 'Compartilhar vídeo'}</button>}
          <a className="secondary" href={resultURL} download={result?.name}><ArrowDownToLine size={18} /> {isSticker ? 'Baixar WebP' : 'Baixar MP4'}</a>
        </div>
        <p>{isSticker ? (canShare ? 'Escolha um app de figurinhas compatível no menu para importar o WebP como figurinha.' : 'Baixe o WebP e importe-o em um app que aceite figurinhas animadas.') : canShare ? 'Escolha WhatsApp no menu de compartilhamento.' : 'Baixe o MP4 e anexe-o em uma conversa do WhatsApp.'}</p>
      </section>}
      {message && <p className="error" role="alert">{message}</p>}
    </main>
    <footer>MP4 é enviado como vídeo. Para usar o WebP como figurinha no WhatsApp, importe o arquivo pelo app de figurinhas.</footer>
  </div>;
}

function Range({ label, display, min, max, value, change }: {
  label: string; display?: string; min: number; max: number; value: number; change: (value: number) => void;
}) {
  return <label className="range"><span>{label} {display && <small aria-hidden="true">{display}</small>}</span>
    <input type="range" aria-label={label} min={min} max={max} step={(max - min) > 200 ? 0.5 : "any"} value={value}
      onChange={event => change(clamp(Number(event.target.value), min, max))} />
  </label>;
}

createRoot(document.getElementById('root')!).render(<App />);
if (import.meta.env.PROD) {
  const manifest = document.createElement('link');
  manifest.rel = 'manifest';
  manifest.href = './app.webmanifest';
  document.head.append(manifest);
  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}
