import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
import { fakeBackend } from './fake-backend';

const PAGE = pathToFileURL(fileURLToPath(new URL('../../index.html', import.meta.url))).href;

const viewports = [
  { width: 1280, height: 800, name: 'desktop' },
  { width: 390, height: 844, name: 'phone' },
  { width: 844, height: 390, name: 'phone-landscape' },
] as const;

async function assertSearchAndYesterdayDoNotOverlap(page: import('@playwright/test').Page) {
  const search = page.locator('.search-bar');
  const yesterday = page.getByRole('region', { name: 'Yesterday' });
  await expect(search).toBeVisible();
  await expect(yesterday).toBeVisible();
  const a = await search.boundingBox();
  const b = await yesterday.boundingBox();
  expect(a).toBeTruthy();
  expect(b).toBeTruthy();
  const overlap =
    a!.x < b!.x + b!.width && b!.x < a!.x + a!.width && a!.y < b!.y + b!.height && b!.y < a!.y + a!.height;
  expect(overlap, 'SearchBar and Yesterday panel overlap').toBe(false);
}

async function overflow(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    return {
      docX: doc.scrollWidth - doc.clientWidth,
      docY: doc.scrollHeight - doc.clientHeight,
      bodyX: body.scrollWidth - body.clientWidth,
      bodyY: body.scrollHeight - body.clientHeight,
    };
  });
}

for (const vp of viewports) {
  test(`zero page overflow with Yesterday and compact memory at ${vp.name}`, async ({ page, context }) => {
    test.setTimeout(180000);
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await fakeBackend(context);
    await page.goto(PAGE);
    await page.getByLabel('Username').fill('Owner');
    await page.getByLabel('Password').fill('e2e only 7Q');
    await page.getByRole('button', { name: 'Create admin' }).click();
    await page.getByRole('main', { name: 'Brain view' }).waitFor({ timeout: 120000 });
    await page.getByRole('region', { name: 'Yesterday' }).waitFor({ timeout: 30000 });
    await assertSearchAndYesterdayDoNotOverlap(page);
    let o = await overflow(page);
    expect(o.docX, 'horizontal doc overflow').toBeLessThanOrEqual(1);
    expect(o.bodyX, 'horizontal body overflow').toBeLessThanOrEqual(1);
    await page.getByRole('button', { name: 'Close Yesterday' }).click();
    await page.getByRole('button', { name: 'Open memory list' }).click({ force: true });
    await page.getByRole('region', { name: 'Memory list' }).waitFor({ timeout: 15000 });
    o = await overflow(page);
    expect(o.docX).toBeLessThanOrEqual(1);
    expect(o.bodyX).toBeLessThanOrEqual(1);
    await page.getByLabel('Close memory list').click();
    await page.getByRole('button', { name: 'Show chat' }).click();
    await page.getByRole('region', { name: 'Live chat' }).waitFor();
    o = await overflow(page);
    expect(o.docX).toBeLessThanOrEqual(1);
    expect(o.bodyX).toBeLessThanOrEqual(1);
  });
}
