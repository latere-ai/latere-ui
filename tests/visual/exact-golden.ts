import { errors, expect as baseExpect, test, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { comparePixels } from './exact-pixels';

type CaptureOptions = Pick<NonNullable<Parameters<Page['screenshot']>[0]>, 'fullPage' | 'clip'> & {
  interaction?: { restore: () => Promise<void>; matches: () => Promise<boolean> };
};
/** Two identical captures are required; no channel tolerance or antialias skipping. */
export async function captureExact(page: Page, options: CaptureOptions = {}) {
  await page.evaluate(() => document.fonts.ready);
  const paused = await page.evaluateHandle(async () => {
    const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    // CSS enter transitions start on the second animation frame. Observe
    // that lifecycle before checking actual animations, including chained ones.
    while (true) {
      await frame(); await frame();
      // An animation on a scroll timeline follows the scroll position and
      // never finishes by itself.
      const finite = document.getAnimations().filter(animation =>
        animation.timeline === document.timeline &&
        animation.effect?.getComputedTiming().iterations !== Infinity &&
        (animation.playState === 'running' || animation.pending));
      if (!finite.length) break;
      await Promise.all(finite.map(animation => animation.finished.catch(() => {})));
    }
    const saved = document.getAnimations()
      .filter(animation => animation.effect?.getComputedTiming().iterations === Infinity)
      .map(animation => ({ animation, time: animation.currentTime, state: animation.playState }));
    for (const { animation } of saved) { animation.pause(); animation.currentTime = 0; }
    await Promise.all(saved.map(({ animation }) => animation.ready));
    return saved;
  });
  let captureFailed = false;
  try {
    return await captureStable(page, options);
  } catch (error) {
    captureFailed = true;
    throw error;
  } finally {
    try {
      try {
        await page.evaluate(saved => {
          for (const { animation, time, state } of saved) {
            animation.currentTime = time;
            if (state === 'running') animation.play();
            else if (state === 'idle') animation.cancel();
            else animation.pause();
          }
        }, paused);
      } finally { await paused.dispose(); }
    } catch (error) {
      // Teardown may close the page while a screenshot is failing. Keep the
      // original capture failure, while still attempting timeline restoration.
      if (!captureFailed) throw error;
    }
  }
}

async function captureStable(page: Page, options: CaptureOptions) {
  const { interaction, ...screenshotOptions } = options;
  // Playwright's animation override changes SVG rasterization between mounts.
  // Capture the settled timeline directly, preserving exact RGBA comparison.
  const deadline = Date.now() + 15000;
  let previous: Buffer | undefined;
  let unstable: { expected: Buffer; actual: Buffer } | undefined;
  let lastTimeout: Error | undefined;
  while (Date.now() < deadline) {
    if (interaction && !await interaction.matches()) {
      previous = undefined;
      await interaction.restore();
    }
    let next: Buffer;
    try {
      // A stalled Chromium capture must not consume the entire test timeout.
      // Playwright cancels its screenshot task on timeout and releases its queue.
      next = await page.screenshot({
        ...screenshotOptions, animations: 'allow', caret: 'hide', scale: 'device',
        timeout: Math.max(1, Math.min(5000, deadline - Date.now())),
      });
    } catch (error) {
      if (!(error instanceof errors.TimeoutError)) throw error;
      lastTimeout = error;
      // A failed capture interrupts the consecutive pair. Compare two fresh
      // successful images; never accept the frame preceding a transport stall.
      previous = undefined;
      continue;
    }
    // Native full-page capture can dispatch mouseleave. Two identical frames
    // are insufficient if both lost the interaction the figure must show.
    if (interaction && !await interaction.matches()) {
      previous = undefined;
      continue;
    }
    if (previous) {
      if (previous.equals(next) || comparePixels(previous, next).equal) return next;
      unstable = { expected: previous, actual: next };
    }
    previous = next;
  }
  if (unstable) {
    for (const [name, data] of Object.entries(unstable)) writeFileSync(test.info().outputPath(`unstable-${name}.png`), data);
  }
  throw new Error('Rendering did not settle to two exactly identical RGBA captures within 15 seconds' +
    (lastTimeout ? `; last screenshot timed out: ${lastTimeout.message}` : ''));
}

export const expect = baseExpect.extend({
  async toMatchGolden(page: Page | Buffer, name: string, options: CaptureOptions = {}) {
    if (this.isNot) throw new Error('Golden verification does not support negation');
    const info = test.info();
    const path = info.snapshotPath(name);
    const actual = Buffer.isBuffer(page) ? page : await captureExact(page, options);
    const update = info.config.updateSnapshots;
    const exists = existsSync(path);
    const expected = exists ? readFileSync(path) : undefined;
    const comparison = expected ? comparePixels(expected, actual) : undefined;
    if (update === 'all' || (update === 'changed' && !comparison?.equal) || (update === 'missing' && !exists)) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, actual);
      return { pass: true, message: () => `Recorded ${name}` };
    }
    if (!comparison?.equal) {
      await info.attach(`${name}-actual`, { body: actual, contentType: 'image/png' });
      if (expected) await info.attach(`${name}-expected`, { body: expected, contentType: 'image/png' });
      if (comparison?.diff) await info.attach(`${name}-diff`, { body: comparison.diff, contentType: 'image/png' });
    }
    return { pass: comparison?.equal ?? false, message: () => `${path}: ${comparison?.message ?? 'Missing golden; explicit recording and review required'}` };
  },
});
