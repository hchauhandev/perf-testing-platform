import type { LoginJourney } from '../../../core/types.ts';

const login: LoginJourney = {
  async run(page, baseUrl) {
    // From this folder's .env, or .env.<environment> when one environment needs another account.
    const user = process.env.PERF_USER;
    const password = process.env.PERF_PASSWORD;
    if (!user || !password) throw new Error('Set PERF_USER and PERF_PASSWORD in projects/<your-project>/.env');

    // Replace the address and the three selectors with your login page's own.
    await page.goto(`${baseUrl}/login`);
    await page.getByLabel('User name').fill(user);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();

    // Logged in = the browser has left the login page.
    await page.waitForURL((url) => !url.pathname.startsWith('/login'));
  },
};

export default login;
