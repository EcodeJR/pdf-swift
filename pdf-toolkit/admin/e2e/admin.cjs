/* Production admin UI checks. Fixtures never connect to production services. */
const fs = require('fs/promises'), path = require('path'), assert = require('assert/strict');
const express = require('../../server/node_modules/express');
const { chromium } = require('../../client/node_modules/playwright-core');
const root = path.resolve(__dirname, '../../..');
let browser, server, page; const errors = [], changes = [];
const permissions = ['overview:read','users:read','users:write','conversions:read','conversions:delete','payments:read','contacts:read','contacts:write','jobs:read','jobs:write','settings:read','settings:write','audit:read','roles:write'];
const user = { id: '000000000000000000000001', name: 'Taylor Morgan', email: 'owner@example.test', role: 'owner', permissions };
const members = [{ _id: '000000000000000000000002', name: 'Alex Rivera', email: 'alex@example.test', role: 'user', isSuspended: false, isPremium: true, premiumExpiresAt: '2027-01-30', subscriptionStatus: 'active', createdAt: '2026-12-01' }];
const settings = { revision: 0, maintenance: false, maintenanceMessage: 'Document processing is temporarily unavailable.', registrationEnabled: true, announcement: '', disabledTools: [] };
const capabilities = { free: { maxFileBytes: 10485760, conversionsPerHour: 5 }, premium: { maxFileBytes: 52428800 }, maxPages: 500, temporaryMinutes: 60 };
const tools = ['pdf-to-word','pdf-to-excel','pdf-to-jpg','word-to-pdf','excel-to-pdf','jpg-to-pdf','compress-pdf','merge-pdf','split-pdf','edit-pdf','protect-pdf','watermark-pdf','unlock-pdf','ocr'];
const pagination = { page: 1, pages: 1, total: 1, limit: 20 };
const collections = {
  users: members,
  conversions: [{ _id: 'conversion-one', originalFileName: 'A long document title with several words for mobile layout verification.pdf', outputFileName: 'report-edited.pdf', userId: { email: 'alex@example.test' }, conversionType: 'edit-pdf', storageType: 'cloud', fileSize: 123456, expiresAt: '2027-01-01' }],
  payments: [{ _id: 'payment-one', transactionId: '123456', txRef: 'pdfswift_test_checkout_reference', userId: { email: 'alex@example.test' }, amount: 5, currency: 'USD', periodEnd: '2027-01-01', createdAt: '2026-12-01' }],
  contacts: [{ _id: 'contact-one', name: 'Alex Rivera', email: 'alex@example.test', subject: 'Help with my document', message: 'Please help me edit my PDF.\nThank you!', status: 'new', adminNotes: '', createdAt: '2026-12-01' }],
  audit: [{ _id: 'audit-one', actorEmail: 'owner@example.test', action: 'user.restore', targetId: members[0]._id, reason: 'Support investigation completed', before: { isSuspended: true }, after: { isSuspended: false }, outcome: 'completed', createdAt: '2026-12-01' }],
};
(async () => {
  await fs.mkdir(path.join(root, 'test-results'), { recursive: true });
  const app = express(); app.use(express.static(path.resolve(__dirname, '../dist')));
  server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.PDFSWIFT_BROWSER || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/usr/bin/google-chrome'), headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  context.setDefaultTimeout(20000); page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
  let authRole = 'owner', failUsers = false;
  await context.route('**/*', async route => {
    const url = new URL(route.request().url()), marker = url.pathname.indexOf('/api/admin');
    if (marker < 0) return url.hostname === '127.0.0.1' ? route.continue() : route.abort();
    const endpoint = url.pathname.slice(marker + 10), method = route.request().method();
    const json = (body, status = 200) => route.fulfill({ status, json: body, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS' } });
    if (method === 'OPTIONS') return json({});
    const body = method === 'GET' ? {} : route.request().postDataJSON() || {};
    if (endpoint === '/login') {
      if (body.password !== 'test-password') return json({ message: 'Unable to sign in with these admin credentials.' }, 401);
      authRole = body.email.startsWith('support') ? 'support' : 'owner';
      return json({ token: 'test-memory-token', user: { ...user, role: authRole, permissions: authRole === 'owner' ? permissions : ['overview:read', 'users:read', 'contacts:read', 'contacts:write'] }, expiresAt: new Date(Date.now() + 1800000).toISOString() });
    }
    if (endpoint === '/logout') return json({ message: 'Signed out.' });
    if (!route.request().headers().authorization) return json({ message: 'Unauthorized' }, 401);
    if (endpoint === '/overview') return json({ users: 1280, suspended: 3, premium: 46, conversions: 824, newContacts: 7, storage: [{ _id: 'cloud', bytes: 54800000, count: 180 }, { _id: 'temporary', bytes: 2400000, count: 28 }], usage: [{ _id: 'edit-pdf', count: 251 }, { _id: 'pdf-to-word', count: 183 }, { _id: 'compress-pdf', count: 94 }], activity: [{ _id: new Date().toISOString().slice(0, 10), count: 32 }], revenue: [{ _id: 'USD', amount: 230, count: 46 }], note: 'Conversion history is retained with files and decreases as files expire.' });
    if (endpoint === '/settings' && method === 'GET') return json({ settings, tools, capabilities });
    if (endpoint === '/system') return json({ database: 'ready', redis: 'ready', nodeVersion: 'v22.13.1', integrations: { payments: true, email: true, libreOfficePathConfigured: false }, note: 'Indicators report configuration, not service health.' });
    if (endpoint === '/jobs' && method === 'GET') return json({ available: true, counts: { waiting: 1, active: 2, failed: 0 }, items: [{ id: 'pending-job', queue: 'conversion', tool: 'pdf-to-word', fileName: 'report.pdf', state: 'waiting', progress: 0, createdAt: '2026-12-01' }], pagination });
    if (method !== 'GET') {
      if (!body.reason || body.confirmPassword !== 'test-password') return json({ message: 'Confirm your current password to make this change.' }, 403);
      changes.push({ endpoint, method, body });
      if (endpoint.startsWith('/users/')) { if (body.action === 'suspend') members[0].isSuspended = true; if (body.action === 'restore') members[0].isSuspended = false; }
      if (endpoint === '/settings') Object.assign(settings, body.settings, { revision: settings.revision + 1 });
      return json({ message: 'Change saved.', settings });
    }
    const collection = endpoint.slice(1);
    if (collection === 'users' && failUsers) return json({ message: 'The admin service could not complete this request.' }, 503);
    if (collections[collection]) return json({ items: collections[collection], pagination });
    return json({ message: 'Fixture missing: ' + endpoint }, 404);
  });
  async function login(email = 'owner@example.test') { await page.goto(base + '/#/'); await page.getByLabel('Email address').fill(email); await page.getByLabel('Password', { exact: true }).fill('test-password'); await page.getByRole('button', { name: 'Sign in to admin' }).click(); await page.getByRole('heading', { name: 'Keep the big picture in view.' }).waitFor(); }
  async function visit(route) {
    await page.goto(base + '/#' + route);
    // Hash navigation resolves before React necessarily commits the new route.
    await page.waitForFunction(() => {
      const active = document.querySelector('#admin-navigation a.active');
      return active && new URL(active.href).hash === location.hash;
    });
    await page.locator('#workspace-main h1').waitFor();
    await page.waitForFunction(() => !document.querySelector('.loading-state'));
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
  }
  async function confirm(reason = 'Review completed by support') { const dialog = page.getByRole('dialog'); await dialog.getByLabel('Reason for this change').fill(reason); await dialog.getByLabel('Confirm your password').fill('test-password'); await dialog.getByRole('button', { name: 'Confirm change' }).click(); await dialog.waitFor({ state: 'hidden' }); }
  await page.goto(base); await page.getByLabel('Email address').fill('owner@example.test'); await page.getByLabel('Password', { exact: true }).fill('wrong-password'); await page.getByRole('button', { name: 'Sign in to admin' }).click(); await page.getByRole('alert').waitFor(); await login();
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0, 'Admin credentials persisted in browser storage');
  await visit('/users'); await page.getByRole('button', { name: 'Manage alex@example.test' }).click(); await page.getByRole('button', { name: 'Suspend account', exact: true }).click();
  await page.getByLabel('Reason for this change').fill('Support investigation in progress'); await page.getByLabel('Confirm your password').fill('wrong-password'); await page.getByRole('button', { name: 'Confirm change' }).click(); await page.getByRole('dialog').getByRole('alert').waitFor(); assert.equal(changes.length, 0);
  await confirm('Support investigation in progress'); assert.equal(changes.at(-1).body.action, 'suspend'); await page.getByRole('table').getByText('Suspended', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Manage alex@example.test' }).click(); await page.keyboard.press('Escape'); assert.equal(await page.getByRole('dialog').count(), 0);
  await visit('/contacts'); await page.getByRole('button', { name: 'Help with my document' }).click(); await page.getByRole('dialog').getByRole('combobox', { name: 'Message status', exact: true }).selectOption('read'); await page.getByLabel('Internal notes').fill('Investigating document formatting.'); await page.getByRole('button', { name: 'Review and save' }).click(); await confirm(); assert.equal(changes.at(-1).body.adminNotes, 'Investigating document formatting.');
  await visit('/settings'); await page.getByLabel('Pause document processing').check(); await page.getByLabel('Public announcement').fill('Scheduled maintenance tonight.'); await page.getByRole('button', { name: 'Review changes' }).click(); await confirm('Scheduled maintenance window'); assert.equal(changes.at(-1).body.settings.maintenance, true);
  await visit('/conversions'); await page.getByRole('button', { name: 'Delete file', exact: true }).click(); await page.getByRole('button', { name: 'Cancel', exact: true }).click(); assert.equal(changes.filter(change => change.method === 'DELETE').length, 0);
  await visit('/jobs'); await page.getByRole('button', { name: 'Cancel job' }).click(); await confirm('Removing an obsolete queued request'); assert.equal(changes.at(-1).endpoint, '/jobs/conversion/pending-job');
  await visit('/audit'); await page.getByRole('button', { name: 'Inspect change' }).click(); await page.getByRole('heading', { name: 'Before', exact: true }).waitFor(); await page.keyboard.press('Escape');
  failUsers = true; await visit('/users'); await page.getByRole('alert').waitFor(); failUsers = false; await page.getByRole('button', { name: 'Try again' }).click(); await page.getByRole('button', { name: 'Manage alex@example.test' }).waitFor();
  const axe = await fs.readFile(require.resolve('../../client/node_modules/axe-core/axe.min.js'), 'utf8');
  const violations = [];
  for (const font of ['', 'Arial, sans-serif']) {
  await page.evaluate(font => { document.documentElement.style.fontFamily = font; }, font);
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 960 });
    for (const route of ['/', '/users', '/conversions', '/payments', '/contacts', '/jobs', '/settings', '/audit', '/future']) {
      await visit(route);
      const overflow = await page.evaluate(() => ({
        width: innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        elements: [...document.querySelectorAll('body *')].filter(element => {
          const bounds = element.getBoundingClientRect();
          // Wide tables are intentional inside their own scrolling region.
          return bounds.width && bounds.right > innerWidth + 2 && !element.closest('.table-scroll');
        }).slice(0, 15).map(element => ({ tag: element.tagName, className: element.getAttribute('class'), right: element.getBoundingClientRect().right })),
      }));
      assert.ok(overflow.scrollWidth <= width + 2, `Overflow at ${width}px ${route} (${font || 'bundled font'}): ${JSON.stringify(overflow)}`);
      if (!font && [1440, 390].includes(width) && ['/', '/users', '/settings'].includes(route)) await page.screenshot({ path: path.join(root, 'test-results', `admin-${route === '/' ? 'overview' : route.slice(1)}-${width}.png`), fullPage: true });
      if (!font && width === 1440) { await page.addScriptTag({ content: axe }); const result = await page.evaluate(() => axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } })); for (const item of result.violations) violations.push({ route, id: item.id, nodes: item.nodes.map(node => node.target) }); }
    }
    console.log(`PASS: admin routes at ${width}px without horizontal overflow (${font || 'bundled font'})`);
  }
  }
  await page.evaluate(() => { document.documentElement.style.fontFamily = ''; });
  await fs.writeFile(path.join(root, 'test-results', 'admin-accessibility.json'), JSON.stringify(violations, null, 2)); assert.deepEqual(violations, [], 'Accessibility violations');
  await page.getByRole('button', { name: 'Open navigation' }).click(); await page.getByRole('link', { name: 'Users & access' }).click(); await page.getByRole('heading', { name: 'People, with the right access.' }).waitFor();
  await page.reload(); await page.getByRole('button', { name: 'Sign in to admin' }).waitFor(); await login('support@example.test'); await page.setViewportSize({ width: 1440, height: 1000 }); assert.equal(await page.getByRole('link', { name: 'Software controls' }).count(), 0); await visit('/settings'); await page.getByRole('heading', { name: 'Keep the big picture in view.' }).waitFor();
  await page.getByRole('button', { name: 'Sign out' }).click(); await page.getByRole('button', { name: 'Sign in to admin' }).waitFor();
  assert.deepEqual(errors, []); console.log('PASS: admin login errors, memory-only sessions, confirmations, support notes, settings, cancellation, audit, recovery, role navigation and accessibility.');
})().catch(async error => { console.error(error); if (page && !page.isClosed()) await page.screenshot({ path: path.join(root, 'test-results', 'admin-failure.png'), fullPage: true }).catch(() => {}); process.exitCode = 1; }).finally(async () => { await browser?.close(); if (server) await new Promise(resolve => server.close(resolve)); });
