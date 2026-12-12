import type { Page } from 'playwright';
import { SetupLostError } from '../../../core/types.ts';

// Replace with whatever your app shows when a page fails, e.g. an error banner's selector.
const ERROR_PAGE = '.error-page';

// Waits until the screen is usable, or stops the session at once if the app shows its error page,
// so 20 runs are not wasted waiting for a page that will never load.
export async function waitForUsableOrError(page: Page, usableSelector: string): Promise<void> {
  const errorPage = page.locator(ERROR_PAGE);
  await page.locator(usableSelector).or(errorPage).first().waitFor();
  if (await errorPage.isVisible()) {
    throw new SetupLostError('The app showed its error page; check the login and the after-login steps');
  }
}
