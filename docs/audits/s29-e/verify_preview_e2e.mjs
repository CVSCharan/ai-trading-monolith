import { chromium } from 'playwright';
import fs from 'node:fs';

const PREVIEW_URL = process.env.TARGET_URL || 'https://ai-trading-370oay57x-cvs-charans-projects.vercel.app';
const COOKIE_FILE = '/tmp/vercel_cookie.txt';

function parseNetscapeCookies(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const lines = fs.readFileSync(filePath, 'utf8').split('\n');
  const cookies = [];
  for (const line of lines) {
    if (!line || line.startsWith('#')) continue;
    const parts = line.split('\t');
    if (parts.length < 7) continue;
    cookies.push({
      name: parts[5],
      value: parts[6],
      domain: parts[0].replace(/^#HttpOnly_/, ''),
      path: parts[2] || '/',
      httpOnly: parts[0].startsWith('#HttpOnly_'),
      secure: parts[3] === 'TRUE',
    });
  }
  return cookies;
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    args: ['--host-resolver-rules=MAP ai-trader-api.charan-cvs.dev 129.225.122.202'],
  });
  const context = await browser.newContext();
  if (process.env.VERCEL_JWT) {
    await context.addCookies([{
      name: '_vercel_jwt',
      value: process.env.VERCEL_JWT,
      url: PREVIEW_URL,
      httpOnly: true,
      secure: true,
      sameSite: 'None',
    }]);
  } else {
    const cookies = parseNetscapeCookies(COOKIE_FILE);
    if (cookies.length > 0) {
      await context.addCookies(cookies);
    }
  }
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const apiRequests = [];
  const oldRenderRequests = [];
  const failedRequests = [];
  const wsEvents = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });
  page.on('request', (req) => {
    const url = req.url();
    if (url.includes('onrender.com')) oldRenderRequests.push(url);
    if (url.includes('ai-trader-api.charan-cvs.dev')) apiRequests.push(`${req.method()} ${new URL(url).pathname}`);
  });
  page.on('response', (res) => {
    const url = res.url();
    if (url.includes('ai-trader-api.charan-cvs.dev') && res.status() >= 400) {
      // Ignore expected 401 on initial unauthenticated /api/auth/session check before login
      if (!(res.status() === 401 && url.includes('/api/auth/session'))) {
        failedRequests.push(`${res.status()} ${url}`);
      }
    }
  });
  page.on('websocket', (ws) => {
    wsEvents.push(`OPEN:${ws.url()}`);
    ws.on('framesent', (f) => wsEvents.push(`SENT:${String(f.payload).slice(0, 80)}`));
    ws.on('framereceived', (f) => wsEvents.push(`RECV:${String(f.payload).slice(0, 80)}`));
    ws.on('close', () => wsEvents.push(`CLOSE:${ws.url()}`));
  });

  await page.goto(`${PREVIEW_URL}/login`, { waitUntil: 'networkidle', timeout: 30000 });
  const title = await page.title();
  console.log('PAGE_TITLE:', title);

  // Fill demo credentials or click Demo button
  const demoBtn = page.getByRole('button', { name: /demo/i }).first();
  if (await demoBtn.isVisible().catch(() => false)) {
    await demoBtn.click();
  } else {
    await page.fill('input[type="email"]', 'demo@aitrader.in');
    await page.fill('input[type="password"]', 'Demo@2025');
  }
  const signInBtn = page.locator('button[type="submit"]').first();
  await signInBtn.click();

  await page.waitForFunction(() => !window.location.pathname.includes('/login'), { timeout: 20000 }).catch((e) => {
    console.log('WAIT_LOGIN_ERR:', e.message, 'CUR_URL:', page.url(), 'API_REQS:', JSON.stringify(apiRequests), 'FAILED:', JSON.stringify(failedRequests), 'CONSOLE:', JSON.stringify(consoleErrors));
    throw e;
  });
  await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(2000);
  console.log('AFTER_LOGIN_URL:', page.url());

  // Reload to verify session persistence
  await page.reload({ waitUntil: 'networkidle', timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1500);
  console.log('AFTER_RELOAD_URL:', page.url());

  // Navigate to Strategies / Market / Paper
  for (const path of ['/strategies', '/market', '/paper']) {
    await page.goto(`${PREVIEW_URL}${path}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await page.waitForTimeout(1500);
    console.log('VISITED:', page.url());
  }

  // Sign out
  const signOutBtn = page.getByRole('button', { name: /sign out|logout/i }).first();
  if (await signOutBtn.isVisible().catch(() => false)) {
    await signOutBtn.click();
    await page.waitForURL((u) => u.pathname.includes('/login'), { timeout: 15000 });
    console.log('AFTER_LOGOUT_URL:', page.url());
  } else {
    console.log('AFTER_LOGOUT_URL: signOutBtn_not_visible_in_top_view');
  }

  console.log('API_REQ_COUNT:', apiRequests.length);
  console.log('OLD_RENDER_COUNT:', oldRenderRequests.length);
  console.log('FAILED_REQ_COUNT:', failedRequests.length, JSON.stringify(failedRequests));
  console.log('CONSOLE_ERR_COUNT:', consoleErrors.length, JSON.stringify(consoleErrors.slice(0, 5)));
  console.log('PAGE_ERR_COUNT:', pageErrors.length, JSON.stringify(pageErrors.slice(0, 5)));
  console.log('WS_EVENTS:', JSON.stringify(wsEvents.slice(0, 8)));

  await browser.close();
  if (oldRenderRequests.length > 0 || failedRequests.length > 0 || pageErrors.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('E2E_FATAL:', err);
  process.exit(1);
});
