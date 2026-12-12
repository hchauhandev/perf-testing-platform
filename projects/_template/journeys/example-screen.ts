import type { Journey } from '../../../core/types.ts';
import { waitForUsableOrError } from './common.ts';

// Usable = the first real data row of the list is visible.
// Pick the element that appears only when the data a person needs has arrived; never a spinner,
// a "Loading..." row, the page title, 'networkidle' or the page 'load' event.
const exampleScreen: Journey = {
  name: 'example-screen',
  path: '/<path-of-the-screen>',
  async waitUntilUsable(page) {
    await waitForUsableOrError(page, 'table.<list-class> tbody tr');
    // Screens that draw the table first and fill it later show a placeholder row; wait until it is gone.
    await page.waitForFunction(() => document.querySelector('table.<list-class> tbody .loading') === null);
  },
};

export default exampleScreen;
