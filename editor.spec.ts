import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

test('recusa arquivos que não são vídeos e alterna o tema', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({
    name: 'arquivo.txt', mimeType: 'text/plain', buffer: Buffer.from('teste'),
  });
  await expect(page.getByRole('alert')).toContainText('Selecione um vídeo');
  const before = await page.locator('html').getAttribute('data-theme');
  await page.getByRole('button', { name: 'Alternar tema' }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', before ?? '');
});

for (const audio of [true, false]) {
  test(`exporta ${audio ? 'MOV com áudio' : 'MP4 sem áudio no modo alternativo'}`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    if (!audio) await page.addInitScript(() => { Reflect.deleteProperty(window, 'VideoEncoder'); });
    const fixture = info.outputPath(audio ? 'entrada.mov' : 'entrada.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=30',
      '-f', 'lavfi', '-i', 'sine=frequency=880:sample_rate=48000', '-t', '5', '-c:v', 'libx264', '-c:a', 'aac', fixture]);
    await page.goto('/');
    await page.locator('input[type=file]').setInputFiles(fixture);
    await expect(page.getByRole('heading', { name: 'Editar vídeo' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    const setRange = async (name: string, value: string) => {
      await page.getByRole('slider', { name, exact: false }).evaluate((element, next) => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        setter.call(element, next);
        element.dispatchEvent(new Event('input', { bubbles: true }));
      }, value);
    };
    await setRange('Início', '1');
    await setRange('Fim', audio ? '3.5' : '2');
    await setRange('Zoom', '1.5');
    await setRange('Horizontal', '0.5');
    await page.getByLabel('Texto ou emoji').fill('Olá 👋');
    if (!audio) await page.getByLabel('Manter áudio original').uncheck();
    await page.getByRole('button', { name: 'Reproduzir trecho' }).click();
    await expect(page.getByRole('button', { name: 'Pausar' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reproduzir trecho' })).toBeVisible();
    await page.getByRole('button', { name: 'Exportar MP4' }).click();
    if (!audio) await expect(page.getByRole('status').filter({ hasText: 'modo de compatibilidade' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Seu vídeo está pronto' })).toBeVisible();
    const url = await page.getByRole('link', { name: 'Baixar MP4' }).getAttribute('href');
    const bytes = await page.evaluate(async url => Array.from(new Uint8Array(await (await fetch(url!)).arrayBuffer())), url);
    const meta = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', '-i', 'pipe:0'],
      { input: Buffer.from(bytes), encoding: 'utf8' }));
    expect(meta.streams[0]).toMatchObject({ codec_name: 'h264', width: 512, height: 512 });
    expect(meta.streams.filter((stream: { codec_name: string }) => stream.codec_name === 'aac')).toHaveLength(audio ? 1 : 0);
    expect(Math.abs(Number(meta.format.duration) - (audio ? 2.5 : 1))).toBeLessThan(.15);
    if (audio) {
      const decoded = execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-map', '0:a:0', '-f', 's16le', 'pipe:1'],
        { input: Buffer.from(bytes) });
      expect(decoded.some((value: number) => value !== 0)).toBeTruthy();
      expect(Math.abs(Number(meta.streams[1].start_time) - Number(meta.streams[0].start_time))).toBeLessThan(.1);
    }
    expect(errors).toEqual([]);
  });
}
