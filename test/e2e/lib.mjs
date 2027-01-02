// Browser helpers for the run against a throwaway DHIS2 (see seed.mjs).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
export const BASE = 'http://localhost:8080';
export const SHOTS = process.env.SHOTS || '/tmp/shots';
const browser = await chromium.launch();
export const errors = [];
export async function signIn(username, password = 'Synthetic-123') {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const r = username && await ctx.request.post(BASE + '/api/auth/login', { data: { username, password } });
  if (r && !r.ok()) throw new Error(`sign in ${username}: ${r.status()}`);
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  page.on('pageerror', e => errors.push(`${username}: ${e.message}`));
  page.on('dialog', d => d.accept());
  const go = async (hash, search = '?redirect=false') => { await page.waitForLoadState('networkidle').catch(() => {}); await page.goto('about:blank'); /* let a reminder pass finish, as a person would */ await page.goto(`${BASE}/api/apps/Signal-management/index.html${search}${hash}`); };
  const api = async (path) => (await ctx.request.get(BASE + '/api' + path)).json();
  return { page, go, api, ctx, shot: (n) => page.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true }) };
}
export const close = () => browser.close();
