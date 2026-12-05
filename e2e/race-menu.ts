import type { Page } from '@playwright/test';

export async function openRaceMenu(page: Page) {
  const summary = page.getByTestId('race-menu-toggle');
  if (!await summary.evaluate((node) => (node.parentElement as HTMLDetailsElement).open)) await summary.click();
}
export async function raceCamera(page: Page, view: 'overview' | 'follow') {
  await openRaceMenu(page);
  await page.getByTestId('board-view-' + view).click();
}
