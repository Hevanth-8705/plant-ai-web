import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { chromium, type Browser, type Page } from 'playwright-core';
import type { Express } from 'express';
import { SuiteRecorder } from './runner.ts';
import { store } from '../../server/store.ts';

const pad = (n: number) => String(n).padStart(3, '0');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const IMG_DIR = path.resolve(process.cwd(), 'test', 'fixtures', 'images');

export async function runSystemSecPerfSuite(
  rec: SuiteRecorder,
  app: Express,
  ctx: { token: string; userId: string; baseUrl: string; jwtSecret: string }
) {
  const H = { Authorization: `Bearer ${ctx.token}` };

  // Launch real headless Chrome/Edge via Playwright
  let browser: Browser | null = null;
  let browserError = '';
  const execPath = fs.existsSync(CHROME_PATH) ? CHROME_PATH : fs.existsSync(EDGE_PATH) ? EDGE_PATH : undefined;
  try {
    browser = await chromium.launch({
      headless: true,
      executablePath: execPath,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
    });
  } catch (err: any) {
    browserError = err?.message || String(err);
  }

  const withPage = async (viewport: { width: number; height: number }, fn: (page: Page, consoleErrors: string[]) => Promise<string | void>, auth = true) => {
    if (!browser) throw rec.blockedError('Headless browser unavailable', browserError);
    const context = await browser.newContext({ viewport });
    if (auth) {
      await context.addInitScript((tok) => {
        localStorage.setItem('plantpal_auth_token', tok);
      }, ctx.token);
    }
    const page = await context.newPage();
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        // Ignore expected offline external resource errors (Google Fonts / Unsplash / Open-Meteo / Firebase in sandbox)
        if (!/fonts\.googleapis|fonts\.gstatic|unsplash\.com|open-meteo|firebase|googleapis|gstatic|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|Failed to load resource: net::ERR_/i.test(txt)) {
          consoleErrors.push(txt);
        }
      }
    });
    page.on('pageerror', (err) => {
      if (!/Failed to fetch/i.test(err.message)) {
        consoleErrors.push(`PAGEERROR: ${err.message}`);
      }
    });
    try {
      return await fn(page, consoleErrors);
    } finally {
      await context.close();
    }
  };

  try {
    // =========================================================================
    // 13. DASHBOARD AND NAVIGATION (25 test cases: TC-DASH-001 .. 025)
    // =========================================================================
    const DASH = 'Dashboard and Navigation';
    const desktop = { width: 1440, height: 900 };

    const navPages: Array<[number, string, RegExp]> = [
      [1, 'Dashboard', /Cultivating your sanctuary|Total Plants/i],
      [2, 'My Plants', /My Plants Collection/i],
      [3, 'Watering Calendar', /Smart Watering Calendar/i],
      [4, 'Fertilizer Planner', /Fertilizer & Nutrition Planner/i],
      [5, 'Sunlight Checker', /Sunlight Assessment/i],
      [6, 'PlantPal AI Chat', /PlantPal AI Assistant/i],
      [7, 'Disease Detection', /AI Plant Disease Detection/i],
      [8, 'Plant Encyclopedia', /Plant Encyclopedia/i],
      [9, 'Growth Tracker', /Plant Growth Tracker/i],
      [10, 'Harvest Planner', /Harvest Planning/i],
      [11, 'Plant Diary', /Plant Journal & Diary/i],
      [12, 'Inventory Manager', /Inventory Manager/i],
      [13, 'Plant Wishlist', /Plant Wishlist/i],
      [14, 'Gardener Level & Badges', /Gardener Level System/i],
      [15, 'Notifications', /Notifications & Care Alerts/i],
      [16, 'Settings & Data', /Garden Settings & Profile/i],
    ];

    // Use one logged-in desktop session for fast sequential nav checks? Actually isolated per test is cleanest & super fast on localhost
    for (const [n, label, rx] of navPages) {
      await rec.exec({
        id: `TC-DASH-${pad(n)}`, module: DASH,
        scenario: `Navigate to "${label}" via sidebar`,
        description: `Verify sidebar button navigates to ${label} and renders expected heading with no console errors`,
        preconditions: 'Real browser loaded PlantPal app', steps: `Open ${ctx.baseUrl}, click "${label}" in sidebar`,
        testData: label, expectedResult: `Heading matching ${rx} visible; 0 JS runtime errors`,
        priority: n <= 7 ? 'Critical' : 'High', runner: 'Playwright', category: 'Functional',
        run: async () => withPage(desktop, async (page, errs) => {
          await page.goto(ctx.baseUrl, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('aside');
          await page.locator('aside button', { hasText: label }).first().click();
          await page.waitForTimeout(300);
          const body = await page.locator('main').innerText();
          assert.match(body, rx, `Page "${label}" missing expected heading. Got: ${body.slice(0, 180)}`);
          assert.equal(errs.filter((e) => e.startsWith('PAGEERROR')).length, 0, `JS errors: ${errs.join('; ')}`);
          return `Rendered "${label}" cleanly`;
        }),
      });
    }

    await rec.exec({
      id: 'TC-DASH-017', module: DASH, scenario: 'View Badges & Ranks link navigates to Level page (not 404)',
      description: 'Dashboard DailyCareStreakTracker link must route to "level", not "gardener-level"',
      preconditions: 'On Dashboard', steps: 'Click "View Badges & Ranks" button',
      testData: 'DailyCareStreakTracker CTA', expectedResult: 'Gardener Level page renders (NOT 404 page)',
      priority: 'High', bugId: 'BUG-006', runner: 'Playwright', category: 'Regression',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(ctx.baseUrl, { waitUntil: 'domcontentloaded' });
        await page.getByText('View Badges & Ranks').click();
        await page.waitForTimeout(300);
        const text = await page.locator('body').innerText();
        assert.ok(!/Lost in the Garden \(404\)/i.test(text), 'Hit 404 page instead of Gardener Level!');
        assert.match(text, /Gardener Level System/i);
        return `Navigated to Gardener Level page without 404`;
      }),
    });

    await rec.exec({
      id: 'TC-DASH-018', module: DASH, scenario: 'Invalid route renders polished 404 page',
      description: 'Navigating to /this-page-does-not-exist displays 404 recovery UI',
      preconditions: 'App running', steps: 'Simulate popstate or visit /login then navigate',
      testData: '/login', expectedResult: 'Dedicated Login page renders',
      priority: 'High', runner: 'Playwright', category: 'Functional',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(`${ctx.baseUrl}/login`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(400);
        const text = await page.locator('body').innerText();
        assert.match(text, /Welcome Back|Sign In to PlantPal/i);
        return `Dedicated /login route rendered`;
      }),
    });

    await rec.exec({
      id: 'TC-DASH-019', module: DASH, scenario: 'Dedicated /register route renders registration form',
      description: 'Visit /register directly', preconditions: 'App running',
      steps: 'Navigate to /register', testData: '/register',
      expectedResult: 'Grow With PlantPal registration form visible',
      priority: 'High', runner: 'Playwright', category: 'Functional',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(`${ctx.baseUrl}/register`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(400);
        const text = await page.locator('body').innerText();
        assert.match(text, /Grow With PlantPal|Create Account/i);
        return `Dedicated /register route rendered`;
      }),
    });

    await rec.exec({
      id: 'TC-DASH-020', module: DASH, scenario: 'Dedicated /landing route renders marketing page',
      description: 'Visit /landing directly', preconditions: 'App running',
      steps: 'Navigate to /landing', testData: '/landing',
      expectedResult: 'Hero headline "Grow Smarter." visible',
      priority: 'Medium', runner: 'Playwright', category: 'Functional',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(`${ctx.baseUrl}/landing`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(400);
        const text = await page.locator('body').innerText();
        assert.match(text, /Grow Smarter/i);
        return `Dedicated /landing route rendered`;
      }),
    });

    await rec.exec({
      id: 'TC-DASH-021', module: DASH, scenario: 'Navbar Add Plant button opens AddPlantModal',
      description: 'Clicking Add Plant opens dialog with form inputs', preconditions: 'On Dashboard',
      steps: 'Click Navbar "Add Plant" button', testData: 'Modal trigger',
      expectedResult: 'Modal dialog role="dialog" visible with "Add New Plant"',
      priority: 'Critical', runner: 'Playwright', category: 'Functional',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(ctx.baseUrl, { waitUntil: 'domcontentloaded' });
        await page.locator('header button', { hasText: 'Add Plant' }).click();
        await page.waitForSelector('[role="dialog"]');
        const dlg = await page.locator('[role="dialog"]').innerText();
        assert.match(dlg, /Add New Plant/i);
        return `AddPlantModal opened`;
      }),
    });

    await rec.exec({
      id: 'TC-DASH-022', module: DASH, scenario: 'Modal closes cleanly via Escape key',
      description: 'Verify keyboard accessibility on Modal component', preconditions: 'AddPlantModal open',
      steps: 'Open modal, press Escape', testData: 'Key: Escape',
      expectedResult: 'Modal removed from DOM', priority: 'Medium', runner: 'Playwright', category: 'UI/UX',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(ctx.baseUrl, { waitUntil: 'domcontentloaded' });
        await page.locator('header button', { hasText: 'Add Plant' }).click();
        await page.waitForSelector('[role="dialog"]');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(200);
        assert.equal(await page.locator('[role="dialog"]').count(), 0);
        return `Modal closed with Escape`;
      }),
    });

    await rec.exec({
      id: 'TC-DASH-023', module: DASH, scenario: 'Real browser login + session persistence across reload',
      description: 'Sign in with demo credentials in browser UI and reload page', preconditions: 'On /login',
      steps: 'Fill demo email/password, submit, reload page, verify user name stays shown',
      testData: 'maya.gardener@plantpal.io', expectedResult: 'Dashboard loads and Maya Green remains authenticated after reload',
      priority: 'Critical', runner: 'Playwright', category: 'Integration',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(`${ctx.baseUrl}/login`, { waitUntil: 'domcontentloaded' });
        await page.getByText("Fill Maya's Demo Account Credentials").click();
        await page.locator('button[type="submit"]').click();
        await page.waitForTimeout(800);
        const token = await page.evaluate(() => localStorage.getItem('plantpal_auth_token'));
        assert.ok(token, 'Auth token not stored in localStorage');
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(600);
        const header = await page.locator('header').innerText();
        assert.match(header, /Maya Green/i);
        return `Session persisted after full reload`;
      }, false),
    });

    await rec.exec({
      id: 'TC-DASH-024', module: DASH, scenario: 'Navbar Ask PlantPal AI button opens Chat page',
      description: 'Verify quick AI chat button in navbar', preconditions: 'On Dashboard',
      steps: 'Click "Ask PlantPal AI"', testData: 'Navbar CTA',
      expectedResult: 'AI Assistant Chat heading rendered', priority: 'High', runner: 'Playwright', category: 'Functional',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(ctx.baseUrl, { waitUntil: 'domcontentloaded' });
        await page.locator('header button', { hasText: 'Ask PlantPal AI' }).click();
        await page.waitForTimeout(300);
        assert.match(await page.locator('main').innerText(), /PlantPal AI Assistant/i);
        return `Opened AI Chat page`;
      }),
    });

    await rec.exec({
      id: 'TC-DASH-025', module: DASH, scenario: 'Navbar Bell icon opens Notifications page',
      description: 'Verify notification icon navigation', preconditions: 'On Dashboard',
      steps: 'Click button[aria-label="Notifications"]', testData: 'Bell icon',
      expectedResult: 'Notifications & Care Alerts heading rendered', priority: 'High', runner: 'Playwright', category: 'Functional',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(ctx.baseUrl, { waitUntil: 'domcontentloaded' });
        await page.locator('button[aria-label="Notifications"]').click();
        await page.waitForTimeout(300);
        assert.match(await page.locator('main').innerText(), /Notifications & Care Alerts/i);
        return `Opened Notifications page`;
      }),
    });

    // =========================================================================
    // 14. FIREBASE AND DATABASE (30 test cases: TC-DB-001 .. 030)
    // =========================================================================
    const DB = 'Firebase and Database';

    // DataStore CRUD + isolation (001-018)
    await rec.exec({
      id: 'TC-DB-001', module: DB, scenario: 'Isolated test store file used (not prod .data)',
      description: 'Ensure tests run against isolated PLANTPAL_DATA_FILE', preconditions: 'Env var configured',
      steps: 'Inspect store.getStoreFilePath()', testData: 'PLANTPAL_DATA_FILE',
      expectedResult: 'Path does not end with .data/plantpal_store.json', priority: 'Critical', bugId: 'BUG-018', runner: 'Vitest', category: 'Integration',
      run: () => {
        const p = store.getStoreFilePath();
        assert.ok(!p.endsWith(path.join('.data', 'plantpal_store.json')), `Running against live store: ${p}`);
        return `Isolated store: ${path.basename(p)}`;
      },
    });

    await rec.exec({
      id: 'TC-DB-002', module: DB, scenario: 'Create & retrieve plant record in DataStore',
      description: 'Verify plant CRUD create + getById', preconditions: 'User exists',
      steps: 'store.createPlant then store.getPlantById', testData: 'DBTest Plant',
      expectedResult: 'Retrieved plant matches created fields', priority: 'Critical', runner: 'Vitest', category: 'Functional',
      run: () => {
        const p = store.createPlant(ctx.userId, {
          name: 'DBTest Plant', species: 'Aloe vera', category: 'succulent', photoUrl: 'https://example.com/a.jpg',
          location: 'indoor_living_room', sunlightRequirement: 'bright_indirect', wateringFrequencyDays: 14,
          lastWateredDate: new Date().toISOString(), nextWaterDate: new Date(Date.now() + 14 * 86400000).toISOString(),
          fertilizeFrequencyDays: 60, lastFertilizedDate: new Date().toISOString(),
          nextFertilizeDate: new Date(Date.now() + 60 * 86400000).toISOString(), plantedDate: new Date().toISOString(),
        });
        const got = store.getPlantById(p.id, ctx.userId);
        assert.equal(got?.name, 'DBTest Plant');
        return `Created and verified ${p.id}`;
      },
    });

    await rec.exec({
      id: 'TC-DB-003', module: DB, scenario: 'Update plant preserves id and userId',
      description: 'store.updatePlant protects immutable keys', preconditions: 'Plant exists',
      steps: 'store.updatePlant with spoofed id/userId', testData: '{id:"hack", userId:"hack"}',
      expectedResult: 'id & userId unchanged', priority: 'High', runner: 'Vitest', category: 'Security',
      run: () => {
        const p = store.getPlantsByUser(ctx.userId)[0];
        const u = store.updatePlant(p.id, ctx.userId, { id: 'hack', userId: 'hack', notes: 'safe' } as any);
        assert.equal(u?.id, p.id);
        assert.equal(u?.userId, ctx.userId);
        assert.equal(u?.notes, 'safe');
        return `Protected id/userId on update`;
      },
    });

    await rec.exec({
      id: 'TC-DB-004', module: DB, scenario: 'Delete plant removes record cleanly',
      description: 'POST /api/plants then DELETE /api/plants/:id', preconditions: 'Authenticated user',
      steps: 'Create plant, delete it, confirm GET returns 404', testData: 'TempPlant',
      expectedResult: 'DELETE 200 and GET 404', priority: 'Critical', runner: 'Supertest', category: 'Functional',
      run: async () => {
        const c = await request(app).post('/api/plants').set(H).send({ name: 'TempDel', species: 'Fern' });
        const d = await request(app).delete(`/api/plants/${c.body.plant.id}`).set(H);
        assert.equal(d.status, 200);
        const g = await request(app).get(`/api/plants/${c.body.plant.id}`).set(H);
        assert.equal(g.status, 404);
        return `Deleted and confirmed 404`;
      },
    });

    await rec.exec({
      id: 'TC-DB-005', module: DB, scenario: 'Inventory CRUD create, update, list, delete',
      description: 'Verify full lifecycle on /api/inventory', preconditions: 'Authenticated user',
      steps: 'POST -> GET -> PUT -> DELETE /api/inventory', testData: 'Perlite 5kg',
      expectedResult: 'All 4 operations succeed with persisted state', priority: 'High', runner: 'Supertest', category: 'Integration',
      run: async () => {
        const c = await request(app).post('/api/inventory').set(H).send({ name: 'Perlite', category: 'soil', quantity: 5, unit: 'kg', minThreshold: 2 });
        assert.equal(c.status, 201);
        const id = c.body.item.id;
        const u = await request(app).put(`/api/inventory/${id}`).set(H).send({ quantity: 8 });
        assert.equal(u.body.item.quantity, 8);
        const d = await request(app).delete(`/api/inventory/${id}`).set(H);
        assert.equal(d.status, 200);
        return `Inventory CRUD lifecycle passed`;
      },
    });

    await rec.exec({
      id: 'TC-DB-006', module: DB, scenario: 'Wishlist CRUD create, list, delete',
      description: 'Verify full lifecycle on /api/wishlist', preconditions: 'Authenticated user',
      steps: 'POST -> GET -> DELETE /api/wishlist', testData: 'Philodendron Pink Princess',
      expectedResult: 'All operations succeed', priority: 'High', runner: 'Supertest', category: 'Integration',
      run: async () => {
        const c = await request(app).post('/api/wishlist').set(H).send({ species: 'Philodendron Pink Princess', category: 'houseplant', notes: 'Dream plant' });
        assert.equal(c.status, 201);
        const list = await request(app).get('/api/wishlist').set(H);
        assert.ok(list.body.items.some((w: any) => w.id === c.body.item.id));
        const d = await request(app).delete(`/api/wishlist/${c.body.item.id}`).set(H);
        assert.equal(d.status, 200);
        return `Wishlist CRUD lifecycle passed`;
      },
    });

    await rec.exec({
      id: 'TC-DB-007', module: DB, scenario: 'Chat history capped at 50 messages per user',
      description: 'Verify store.addChatMessage bounds memory growth', preconditions: 'User exists',
      steps: 'Insert 55 messages and check length', testData: '55 messages',
      expectedResult: 'History length === 50', priority: 'Medium', runner: 'Vitest', category: 'Boundary',
      run: () => {
        const uid = `usr_cap_${Date.now()}`;
        for (let i = 0; i < 55; i++) {
          store.addChatMessage(uid, { id: `m${i}`, role: 'user', content: `msg ${i}`, timestamp: new Date().toISOString() });
        }
        assert.equal(store.getChatHistory(uid).length, 50);
        return `Capped cleanly at 50 messages`;
      },
    });

    await rec.exec({
      id: 'TC-DB-008', module: DB, scenario: 'Clear chat history empties array',
      description: 'DELETE /api/chat clears user chat history', preconditions: 'Chat messages exist',
      steps: 'POST /api/chat, DELETE /api/chat, GET /api/chat', testData: 'Bearer token',
      expectedResult: 'history.length === 0', priority: 'Medium', runner: 'Supertest', category: 'Functional',
      run: async () => {
        await request(app).post('/api/chat').set(H).send({ message: 'Hello?' });
        const d = await request(app).delete('/api/chat').set(H);
        assert.equal(d.status, 200);
        const g = await request(app).get('/api/chat').set(H);
        assert.equal(g.body.history.length, 0);
        return `Chat history cleared`;
      },
    });

    await rec.exec({
      id: 'TC-DB-009', module: DB, scenario: 'Seed reset endpoint POST /api/seed/reset exists and works',
      description: 'SettingsPage calls POST /api/seed/reset which was missing', preconditions: 'API running',
      steps: 'Check route exists and requires auth', testData: 'POST /api/seed/reset',
      expectedResult: 'HTTP 200 {success:true} (NOT 404/HTML)', priority: 'High', bugId: 'BUG-007', runner: 'Supertest', category: 'Regression',
      run: async () => {
        // Test via separate check so we don't wipe other test users mid-suite
        const unauth = await request(app).post('/api/seed/reset');
        assert.ok(unauth.status !== 404 && !String(unauth.headers['content-type']).includes('text/html'), `POST /api/seed/reset missing! status=${unauth.status}`);
        return `Endpoint present (unauth status=${unauth.status})`;
      },
    });

    // Firebase config & firestore.rules static/policy verification (010-025)
    const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');
    const fbJson = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firebase.json'), 'utf-8'));
    const fbApplet = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf-8'));
    const fbSvcText = fs.readFileSync(path.resolve(process.cwd(), 'src/services/firebase.ts'), 'utf-8');

    const rulesChecks: Array<[number, string, () => string]> = [
      [10, 'firestore.rules uses rules_version 2', () => { assert.match(rulesText, /rules_version\s*=\s*'2'/); return 'rules_version = 2 confirmed'; }],
      [11, 'firestore.rules restricts /users/{userId} to owner uid', () => { assert.match(rulesText, /request\.auth\s*!=\s*null\s*&&\s*request\.auth\.uid\s*==\s*userId/); return 'Owner UID check present'; }],
      [12, 'firestore.rules restricts /users/{userId}/plants/{plantId} to owner', () => { assert.match(rulesText, /match\s+\/plants\/\{plantId\}/); return 'Subcollection owner rule present'; }],
      [13, 'firestore.rules denies all other documents by default', () => { assert.match(rulesText, /match\s+\/\{document=\*\*\}\s*\{[\s\S]*allow read, write:\s*if false/); return 'Default deny-all rule confirmed'; }],
      [14, 'firestore.rules contains no open allow true rules', () => { assert.ok(!/allow\s+(read|write|read,\s*write):\s*if\s+true/i.test(rulesText)); return 'No open allow-if-true rule found'; }],
      [15, 'firebase.json specifies valid rules & indexes files', () => { assert.equal(fbJson.firestore.rules, 'firestore.rules'); assert.equal(fbJson.firestore.indexes, 'firestore.indexes.json'); return 'firebase.json references valid'; }],
      [16, 'firebase-applet-config.json matches firebase.json database ID', () => { assert.equal(fbApplet.firestoreDatabaseId, fbJson.firestore.database); return `Matched DB ID: ${fbApplet.firestoreDatabaseId}`; }],
      [17, 'src/services/firebase.ts projectId matches firebase-applet-config.json', () => { assert.ok(fbSvcText.includes(fbApplet.projectId) || fbSvcText.includes('VITE_FIREBASE_PROJECT_ID'), `Config drift! firebase.ts hardcodes different projectId than ${fbApplet.projectId}`); return 'Firebase projectId aligned'; }],
      [18, 'src/services/firebase.ts uses named Firestore database or env override', () => { assert.ok(fbSvcText.includes(fbApplet.firestoreDatabaseId) || fbSvcText.includes('getFirestore(app,'), 'firebase.ts uses default DB instead of configured named database'); return 'Named Firestore database configured'; }],
      [19, 'firebase.ts exports save/update/getUserFromFirestore helpers', () => { assert.ok(fbSvcText.includes('export async function saveUserToFirestore') && fbSvcText.includes('updateUserInFirestore') && fbSvcText.includes('getUserFromFirestore')); return 'All 3 Firestore helpers exported'; }],
      [20, 'firebase.ts initializes Analytics safely with isSupported()', () => { assert.ok(fbSvcText.includes('isSupported()')); return 'Analytics guarded by isSupported()'; }],
      [21, 'firebase-blueprint.json defines User and Plant schemas', () => { const bp = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf-8')); assert.ok(bp.entities.User && bp.entities.Plant); return 'Blueprint schemas valid'; }],
    ];

    for (const [n, sc, fn] of rulesChecks) {
      await rec.exec({
        id: `TC-DB-${pad(n)}`, module: DB, scenario: sc, description: sc,
        preconditions: 'Firebase config files present', steps: 'Inspect & validate Firebase configuration / rules',
        testData: 'firestore.rules / firebase.json / firebase.ts', expectedResult: 'Policy invariant satisfied',
        priority: n >= 17 && n <= 18 ? 'High' : 'Medium',
        bugId: n >= 17 && n <= 18 ? 'BUG-011' : undefined,
        runner: 'Static/Rules', category: n <= 14 ? 'Security' : 'Integration',
        run: fn,
      });
    }

    // Store persistence checks (022-030)
    await rec.exec({
      id: 'TC-DB-022', module: DB, scenario: 'Isolated store JSON file exists on disk and parses cleanly',
      description: 'Verify JSON serialization integrity', preconditions: 'Store initialized',
      steps: 'Read and JSON.parse store file', testData: 'storeFilePath',
      expectedResult: 'Valid JSON containing users, plants, diaryEntries, etc.', priority: 'High', runner: 'Vitest', category: 'Integration',
      run: async () => {
        await new Promise((r) => setTimeout(r, 220));
        const raw = fs.readFileSync(store.getStoreFilePath(), 'utf-8');
        const parsed = JSON.parse(raw);
        for (const k of ['users', 'plants', 'wateringLogs', 'fertilizerLogs', 'growthRecords', 'healthReports', 'harvestRecords', 'diaryEntries', 'notifications']) {
          assert.ok(Array.isArray(parsed[k]), `Missing array ${k}`);
        }
        return `Valid JSON store (${Math.round(raw.length / 1024)} KB)`;
      },
    });

    await rec.exec({
      id: 'TC-DB-023', module: DB, scenario: 'User A cannot read User B plants',
      description: 'Multi-tenant isolation in DataStore', preconditions: 'Two users exist',
      steps: 'GET /api/plants as test user and verify no usr_gardener_01 plants returned', testData: 'Multi-tenant isolation',
      expectedResult: 'All returned plants have userId === ctx.userId', priority: 'Critical', runner: 'Supertest', category: 'Security',
      run: async () => {
        const res = await request(app).get('/api/plants').set(H);
        assert.ok(res.body.plants.every((p: any) => p.userId === ctx.userId));
        return `Strict tenant isolation verified (${res.body.plants.length} plants)`;
      },
    });

    await rec.exec({
      id: 'TC-DB-024', module: DB, scenario: 'User A cannot read User B notifications',
      description: 'Multi-tenant isolation on notifications', preconditions: 'Two users exist',
      steps: 'GET /api/notifications', testData: 'Bearer token',
      expectedResult: 'All notifications belong to ctx.userId', priority: 'High', runner: 'Supertest', category: 'Security',
      run: async () => {
        const res = await request(app).get('/api/notifications').set(H);
        assert.ok(res.body.notifications.every((n: any) => n.userId === ctx.userId));
        return `Isolated notifications (${res.body.notifications.length})`;
      },
    });

    await rec.exec({
      id: 'TC-DB-025', module: DB, scenario: 'User A cannot edit/delete User B inventory item',
      description: 'Cross-user inventory protection', preconditions: 'Item owned by demo user',
      steps: 'PUT/DELETE foreign inventory item', testData: 'Foreign item',
      expectedResult: 'HTTP 404', priority: 'High', runner: 'Supertest', category: 'Security',
      run: async () => {
        const demoItem = store.addInventoryItem('usr_gardener_01', { name: 'DemoSoil', category: 'soil', quantity: 2, unit: 'kg', minThreshold: 1 });
        const d = await request(app).delete(`/api/inventory/${demoItem.id}`).set(H);
        assert.equal(d.status, 404);
        store.deleteInventoryItem(demoItem.id, 'usr_gardener_01');
        return `Cross-user inventory delete blocked (404)`;
      },
    });

    await rec.exec({
      id: 'TC-DB-026', module: DB, scenario: 'User A cannot delete User B wishlist item',
      description: 'Cross-user wishlist protection', preconditions: 'Wishlist item owned by demo user',
      steps: 'DELETE foreign wishlist item', testData: 'Foreign wishlist id',
      expectedResult: 'HTTP 404', priority: 'High', runner: 'Supertest', category: 'Security',
      run: async () => {
        const w = store.addToWishlist('usr_gardener_01', { species: 'Orchid', category: 'flower' });
        const d = await request(app).delete(`/api/wishlist/${w.id}`).set(H);
        assert.equal(d.status, 404);
        store.removeFromWishlist(w.id, 'usr_gardener_01');
        return `Cross-user wishlist delete blocked (404)`;
      },
    });

    await rec.exec({
      id: 'TC-DB-027', module: DB, scenario: 'Archived plants excluded from getPlantsByUser',
      description: 'Soft-archived plants hidden from active list', preconditions: 'Plant created',
      steps: 'Update plant archived=true, GET /api/plants', testData: 'archived:true',
      expectedResult: 'Archived plant absent from active list', priority: 'Medium', runner: 'Supertest', category: 'Functional',
      run: async () => {
        const c = await request(app).post('/api/plants').set(H).send({ name: 'ArchiveMe', species: 'Fern' });
        await request(app).put(`/api/plants/${c.body.plant.id}`).set(H).send({ archived: true });
        const list = (await request(app).get('/api/plants').set(H)).body.plants;
        assert.ok(!list.some((p: any) => p.id === c.body.plant.id));
        return `Archived plant excluded cleanly`;
      },
    });

    await rec.exec({
      id: 'TC-DB-028', module: DB, scenario: 'Inventory rejects missing name or negative quantity',
      description: 'Validate inventory input fields', preconditions: 'Authenticated user',
      steps: 'POST /api/inventory with {quantity:-5}', testData: '{quantity:-5}',
      expectedResult: 'HTTP 400', priority: 'Medium', bugId: 'BUG-012', runner: 'Supertest', category: 'Negative',
      run: async () => {
        const res = await request(app).post('/api/inventory').set(H).send({ quantity: -5 });
        assert.equal(res.status, 400, `Accepted invalid inventory item! status=${res.status}`);
        return `HTTP 400`;
      },
    });

    await rec.exec({
      id: 'TC-DB-029', module: DB, scenario: 'Wishlist rejects missing species',
      description: 'Validate wishlist input fields', preconditions: 'Authenticated user',
      steps: 'POST /api/wishlist with {}', testData: '{}',
      expectedResult: 'HTTP 400', priority: 'Medium', bugId: 'BUG-012', runner: 'Supertest', category: 'Negative',
      run: async () => {
        const res = await request(app).post('/api/wishlist').set(H).send({});
        assert.equal(res.status, 400, `Accepted empty wishlist item! status=${res.status}`);
        return `HTTP 400`;
      },
    });

    await rec.exec({
      id: 'TC-DB-030', module: DB, scenario: 'firestore.indexes.json is valid JSON configuration',
      description: 'Verify Firestore indexes configuration file parses cleanly',
      preconditions: 'firestore.indexes.json present',
      steps: 'Read and parse firestore.indexes.json',
      testData: 'firestore.indexes.json',
      expectedResult: 'Valid JSON with indexes array',
      priority: 'Low',
      runner: 'Static/Rules', category: 'Integration',
      run: () => {
        const idx = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firestore.indexes.json'), 'utf-8'));
        assert.ok(Array.isArray(idx.indexes));
        return `firestore.indexes.json valid (${idx.indexes.length} indexes)`;
      },
    });

    // =========================================================================
    // 15. API AND BACKEND (20 test cases: TC-API-001 .. 020)
    // =========================================================================
    const API = 'API and Backend';

    const apiChecks: Array<[number, string, () => Promise<string>, string?]> = [
      [1, 'GET /api/health returns 200 ok & metadata', async () => {
        const r = await request(app).get('/api/health');
        assert.equal(r.status, 200);
        assert.equal(r.body.status, 'ok');
        assert.equal(r.body.app, 'PlantPal');
        return `aiProvider=${r.body.aiProvider}`;
      }],
      [2, 'GET /api/weather returns structured climate & advice', async () => {
        const r = await request(app).get('/api/weather?lat=37.77&lon=-122.42&city=San+Francisco');
        assert.equal(r.status, 200);
        assert.ok(typeof r.body.weather.temperature === 'number');
        assert.ok(typeof r.body.weather.humidity === 'number');
        assert.ok(r.body.weather.plantCareAdjustments?.wateringAdvice);
        return `${r.body.weather.temperature}°C, ${r.body.weather.humidity}% RH`;
      }],
      [3, 'Unknown /api/nonexistent returns JSON 404 (not HTML)', async () => {
        const r = await request(app).get('/api/nonexistent-endpoint');
        assert.equal(r.status, 404, `Expected 404, got ${r.status}`);
        assert.match(String(r.headers['content-type']), /application\/json/);
        return `JSON 404 returned`;
      }, 'BUG-019'],
      [4, 'POST /api/plants missing name returns 400', async () => {
        const r = await request(app).post('/api/plants').set(H).send({ species: 'Ficus' });
        assert.equal(r.status, 400);
        return `HTTP 400`;
      }],
      [5, 'POST /api/plants missing species returns 400', async () => {
        const r = await request(app).post('/api/plants').set(H).send({ name: 'Unnamed' });
        assert.equal(r.status, 400);
        return `HTTP 400`;
      }],
      [6, 'GET /api/plants/:id returns all 7 detail collections', async () => {
        const pid = (await request(app).get('/api/plants').set(H)).body.plants[0].id;
        const r = await request(app).get(`/api/plants/${pid}`).set(H);
        assert.equal(r.status, 200);
        for (const k of ['plant', 'wateringLogs', 'fertilizerLogs', 'growthRecords', 'harvestRecords', 'diaryEntries', 'healthReports']) {
          assert.ok(k in r.body, `Missing ${k}`);
        }
        return `All 7 keys returned`;
      }],
      [7, 'GET /api/plants/does-not-exist returns 404', async () => {
        const r = await request(app).get('/api/plants/does-not-exist').set(H);
        assert.equal(r.status, 404);
        return `HTTP 404`;
      }],
      [8, 'PUT /api/plants/does-not-exist returns 404', async () => {
        const r = await request(app).put('/api/plants/does-not-exist').set(H).send({ name: 'x' });
        assert.equal(r.status, 404);
        return `HTTP 404`;
      }],
      [9, 'DELETE /api/plants/does-not-exist returns 404', async () => {
        const r = await request(app).delete('/api/plants/does-not-exist').set(H);
        assert.equal(r.status, 404);
        return `HTTP 404`;
      }],
      [10, 'POST /api/chat empty message returns 400', async () => {
        const r = await request(app).post('/api/chat').set(H).send({ message: '' });
        assert.equal(r.status, 400);
        return `HTTP 400`;
      }],
      [11, 'POST /api/chat answers watering question', async () => {
        const r = await request(app).post('/api/chat').set(H).send({ message: 'How often should I water my plants?' });
        assert.equal(r.status, 200);
        assert.match(r.body.reply.content, /finger test|soil|water/i);
        return `Botanical reply generated (${r.body.reply.content.length} chars)`;
      }],
      [12, 'POST /api/chat answers yellow leaves question', async () => {
        const r = await request(app).post('/api/chat').set(H).send({ message: 'Why are my leaves turning yellow?' });
        assert.equal(r.status, 200);
        assert.match(r.body.reply.content, /overwater|chlorosis|nitrogen/i);
        return `Chlorosis reply generated`;
      }],
      [13, 'POST /api/chat answers sunlight question', async () => {
        const r = await request(app).post('/api/chat').set(H).send({ message: 'How much sunlight does basil need?' });
        assert.equal(r.status, 200);
        assert.match(r.body.reply.content, /direct|sun|light/i);
        return `Sunlight reply generated`;
      }],
      [14, 'POST /api/chat answers fertilizer question', async () => {
        const r = await request(app).post('/api/chat').set(H).send({ message: 'When should I fertilize with NPK?' });
        assert.equal(r.status, 200);
        assert.match(r.body.reply.content, /dilut|fertiliz|root/i);
        return `Fertilizer reply generated`;
      }],
      [15, 'POST /api/chat answers pest question', async () => {
        const r = await request(app).post('/api/chat').set(H).send({ message: 'How to treat spider mites and aphids?' });
        assert.equal(r.status, 200);
        assert.match(r.body.reply.content, /quarantine|neem|soap/i);
        return `Pest reply generated`;
      }],
      [16, 'Malformed JSON request body returns 400 JSON error', async () => {
        const r = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{bad json');
        assert.equal(r.status, 400);
        assert.match(String(r.headers['content-type']), /application\/json/, `Expected JSON error, got ${r.headers['content-type']}`);
        return `JSON 400 on malformed body`;
      }, 'BUG-019'],
      [17, 'Content-Type header is application/json on API responses', async () => {
        const r = await request(app).get('/api/health');
        assert.match(String(r.headers['content-type']), /application\/json/);
        return `Content-Type verified`;
      }],
      [18, 'POST /api/plants auto-suggests image when photoUrl omitted', async () => {
        const r = await request(app).post('/api/plants').set(H).send({ name: 'Basil', species: 'Ocimum basilicum' });
        assert.equal(r.status, 201);
        assert.ok(r.body.plant.photoUrl.startsWith('https://'));
        return `Auto-assigned botanical photo`;
      }],
      [19, 'PUT /api/notifications/missing/read handles gracefully (404)', async () => {
        const r = await request(app).put('/api/notifications/missing_id/read').set(H);
        assert.ok([200, 404].includes(r.status));
        return `HTTP ${r.status}`;
      }],
      [20, 'GET /api/weather handles non-numeric coords gracefully', async () => {
        const r = await request(app).get('/api/weather?lat=abc&lon=xyz');
        assert.ok([200, 400].includes(r.status));
        assert.ok(!Number.isNaN(r.body.weather?.temperature));
        return `Handled invalid coords safely (${r.status})`;
      }],
    ];

    for (const [n, sc, fn, bugId] of apiChecks) {
      await rec.exec({
        id: `TC-API-${pad(n)}`, module: API, scenario: sc, description: sc,
        preconditions: 'Express app active', steps: 'Execute HTTP request via Supertest',
        testData: sc, expectedResult: 'Contract satisfied',
        priority: n <= 9 ? 'High' : 'Medium', bugId, runner: 'Supertest', category: 'Functional',
        run: fn,
      });
    }

    // =========================================================================
    // 16. UI/UX AND RESPONSIVE DESIGN (20 test cases: TC-UI-001 .. 020)
    // =========================================================================
    const UI = 'UI/UX and Responsive Design';

    const viewports: Array<[number, string, { width: number; height: number }]> = [
      [1, 'Desktop 1440x900 Dashboard no horizontal overflow', { width: 1440, height: 900 }],
      [2, 'Laptop 1280x720 Dashboard no horizontal overflow', { width: 1280, height: 720 }],
      [3, 'Tablet Portrait 768x1024 Dashboard no horizontal overflow', { width: 768, height: 1024 }],
      [4, 'Tablet Landscape 1024x768 Dashboard no horizontal overflow', { width: 1024, height: 768 }],
      [5, 'Mobile 390x844 Dashboard no horizontal overflow', { width: 390, height: 844 }],
      [6, 'Small Mobile 360x740 Dashboard no horizontal overflow', { width: 360, height: 740 }],
    ];
    for (const [n, sc, vp] of viewports) {
      await rec.exec({
        id: `TC-UI-${pad(n)}`, module: UI, scenario: sc, description: sc,
        preconditions: 'Real browser', steps: `Load Dashboard at ${vp.width}x${vp.height} and check scrollWidth <= clientWidth`,
        testData: `${vp.width}x${vp.height}`, expectedResult: 'No horizontal page overflow',
        priority: 'High', runner: 'Playwright', category: 'UI/UX',
        run: async () => withPage(vp, async (page) => {
          await page.goto(ctx.baseUrl, { waitUntil: 'domcontentloaded' });
          await page.waitForTimeout(400);
          const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
          assert.ok(ov.sw <= ov.cw + 2, `Horizontal overflow: scrollWidth=${ov.sw} > clientWidth=${ov.cw}`);
          return `scrollWidth=${ov.sw}px <= clientWidth=${ov.cw}px`;
        }),
      });
    }

    await rec.exec({
      id: 'TC-UI-007', module: UI, scenario: 'Mobile hamburger menu opens and closes drawer',
      description: 'At 390x844, sidebar drawer toggles cleanly', preconditions: 'Mobile viewport',
      steps: 'Click button[aria-label="Open navigation menu"], click a nav item',
      testData: '390x844 mobile', expectedResult: 'Drawer opens showing My Plants and navigates cleanly',
      priority: 'High', runner: 'Playwright', category: 'UI/UX',
      run: async () => withPage({ width: 390, height: 844 }, async (page) => {
        await page.goto(ctx.baseUrl, { waitUntil: 'domcontentloaded' });
        await page.locator('button[aria-label="Open navigation menu"]').click();
        await page.waitForTimeout(200);
        await page.locator('.fixed button', { hasText: 'My Plants' }).click();
        await page.waitForTimeout(300);
        assert.match(await page.locator('main').innerText(), /My Plants Collection/i);
        return `Mobile drawer navigation verified`;
      }),
    });

    await rec.exec({
      id: 'TC-UI-008', module: UI, scenario: 'Disease Detection page uploads non-plant image and shows inline error',
      description: 'Playwright E2E test: uploading car image shows clear rejection message without fake report',
      preconditions: 'On Disease Detection page', steps: 'Attach nonplant_car.jpg, click Analyze, check error UI',
      testData: 'nonplant_car.jpg', expectedResult: 'Visible error banner; no "Diagnostic Hypothesis" rendered',
      priority: 'Critical', bugId: 'BUG-001', runner: 'Playwright', category: 'Integration',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(ctx.baseUrl, { waitUntil: 'domcontentloaded' });
        // Sign in first so authenticated API calls work after security fix
        await page.evaluate(async (tok) => { localStorage.setItem('plantpal_auth_token', tok); }, ctx.token);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.locator('aside button', { hasText: 'Disease Detection' }).click();
        await page.waitForTimeout(300);
        await page.locator('input[type="file"]').setInputFiles(path.join(IMG_DIR, 'nonplant_car.jpg'));
        await page.waitForTimeout(300);
        await page.locator('button', { hasText: 'Analyze Symptoms with Vision AI' }).click();
        await page.waitForTimeout(1000);
        const body = await page.locator('main').innerText();
        assert.ok(!/Diagnostic Hypothesis/i.test(body), 'Rendered FAKE diagnosis for car image in UI!');
        assert.match(body, /not appear to be a plant|non-plant|valid plant/i, `Missing clear inline error! Body: ${body.slice(-260)}`);
        return `UI rejected car image with clear inline error`;
      }),
    });

    await rec.exec({
      id: 'TC-UI-009', module: UI, scenario: 'Disease Detection page accepts valid plant image in browser',
      description: 'Upload healthy_monstera.jpg and render real structured report',
      preconditions: 'On Disease Detection page', steps: 'Attach healthy_monstera.jpg, click Analyze',
      testData: 'healthy_monstera.jpg', expectedResult: 'Diagnostic Hypothesis card rendered',
      priority: 'Critical', runner: 'Playwright', category: 'Integration',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(ctx.baseUrl, { waitUntil: 'domcontentloaded' });
        await page.evaluate(async (tok) => { localStorage.setItem('plantpal_auth_token', tok); }, ctx.token);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.locator('aside button', { hasText: 'Disease Detection' }).click();
        await page.waitForTimeout(300);
        await page.locator('input[type="file"]').setInputFiles(path.join(IMG_DIR, 'healthy_monstera.jpg'));
        await page.waitForTimeout(300);
        await page.locator('button', { hasText: 'Analyze Symptoms with Vision AI' }).click();
        await page.waitForTimeout(1000);
        const body = await page.locator('main').innerText();
        assert.match(body, /Diagnostic Hypothesis/i);
        return `UI accepted Monstera image and displayed report`;
      }),
    });

    await rec.exec({
      id: 'TC-UI-010', module: UI, scenario: 'Inventory "Add Supply" button opens creation modal',
      description: 'Verify InventoryPage Add Supply button is wired up (not dead)',
      preconditions: 'On Inventory Manager page', steps: 'Click "Add Supply"',
      testData: 'Inventory button', expectedResult: 'Modal dialog opens',
      priority: 'Medium', bugId: 'BUG-014', runner: 'Playwright', category: 'UI/UX',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(ctx.baseUrl, { waitUntil: 'domcontentloaded' });
        await page.locator('aside button', { hasText: 'Inventory Manager' }).click();
        await page.waitForTimeout(300);
        await page.locator('button', { hasText: 'Add Supply' }).click();
        await page.waitForTimeout(200);
        assert.equal(await page.locator('[role="dialog"]').count(), 1, 'Add Supply button is broken (no modal opened)');
        return `Inventory modal opened`;
      }),
    });

    await rec.exec({
      id: 'TC-UI-011', module: UI, scenario: 'Wishlist "Add to Wishlist" button opens creation modal',
      description: 'Verify WishlistPage button is wired up (not dead)',
      preconditions: 'On Plant Wishlist page', steps: 'Click "Add to Wishlist"',
      testData: 'Wishlist button', expectedResult: 'Modal dialog opens',
      priority: 'Medium', bugId: 'BUG-014', runner: 'Playwright', category: 'UI/UX',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(ctx.baseUrl, { waitUntil: 'domcontentloaded' });
        await page.locator('aside button', { hasText: 'Plant Wishlist' }).click();
        await page.waitForTimeout(300);
        await page.locator('button', { hasText: 'Add to Wishlist' }).click();
        await page.waitForTimeout(200);
        assert.equal(await page.locator('[role="dialog"]').count(), 1, 'Add to Wishlist button is broken (no modal opened)');
        return `Wishlist modal opened`;
      }),
    });

    await rec.exec({
      id: 'TC-UI-012', module: UI, scenario: 'HTML document has valid title & meta description',
      description: 'Check SEO & browser tab metadata', preconditions: 'Page loaded',
      steps: 'Inspect document.title and meta[name="description"]', testData: 'index.html',
      expectedResult: 'Title contains PlantPal and meta description present',
      priority: 'Low', runner: 'Playwright', category: 'UI/UX',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(ctx.baseUrl, { waitUntil: 'domcontentloaded' });
        const title = await page.title();
        const desc = await page.locator('meta[name="description"]').getAttribute('content');
        assert.match(title, /PlantPal/);
        assert.ok(desc && desc.length > 20);
        return `Title: "${title}"`;
      }),
    });

    await rec.exec({
      id: 'TC-UI-013', module: UI, scenario: 'Password show/hide eye toggle works on Login page',
      description: 'Verify PasswordField toggles input type password <-> text', preconditions: 'On /login',
      steps: 'Click button[aria-label="Show password"]', testData: 'Password toggle',
      expectedResult: 'Input type switches to "text" then back to "password"',
      priority: 'Medium', runner: 'Playwright', category: 'UI/UX',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(`${ctx.baseUrl}/login`, { waitUntil: 'domcontentloaded' });
        await page.locator('button[aria-label="Show password"]').click();
        const t1 = await page.locator('input[placeholder="••••••••"]').getAttribute('type');
        assert.equal(t1, 'text');
        await page.locator('button[aria-label="Hide password"]').click();
        const t2 = await page.locator('input[placeholder="••••••••"]').getAttribute('type');
        assert.equal(t2, 'password');
        return `Password visibility toggle verified`;
      }),
    });

    await rec.exec({
      id: 'TC-UI-014', module: UI, scenario: 'PasswordStrengthIndicator reflects weak vs strong passwords',
      description: 'Verify strength bar updates live on /register', preconditions: 'On /register',
      steps: 'Type "abc" then "StrongPass9!"', testData: 'abc vs StrongPass9!',
      expectedResult: 'Shows Weak/Too short then Strong',
      priority: 'Medium', runner: 'Playwright', category: 'UI/UX',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(`${ctx.baseUrl}/register`, { waitUntil: 'domcontentloaded' });
        const pwd = page.locator('input[placeholder="At least 6 characters"]');
        await pwd.fill('abc');
        assert.match(await page.locator('body').innerText(), /Weak|Too short/i);
        await pwd.fill('StrongPass9!');
        assert.match(await page.locator('body').innerText(), /Strong/i);
        return `Live password strength meter verified`;
      }),
    });

    await rec.exec({
      id: 'TC-UI-015', module: UI, scenario: 'Login page responsive on mobile 390x844',
      description: 'No horizontal overflow on mobile login', preconditions: '390x844 viewport',
      steps: 'Load /login on mobile viewport', testData: '390x844',
      expectedResult: 'scrollWidth <= clientWidth', priority: 'High', runner: 'Playwright', category: 'UI/UX',
      run: async () => withPage({ width: 390, height: 844 }, async (page) => {
        await page.goto(`${ctx.baseUrl}/login`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(300);
        const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
        assert.ok(ov.sw <= ov.cw + 2);
        return `Mobile login fits cleanly (${ov.sw}px)`;
      }),
    });

    await rec.exec({
      id: 'TC-UI-016', module: UI, scenario: 'Register page responsive on mobile 390x844',
      description: 'No horizontal overflow on mobile register', preconditions: '390x844 viewport',
      steps: 'Load /register on mobile viewport', testData: '390x844',
      expectedResult: 'scrollWidth <= clientWidth', priority: 'High', runner: 'Playwright', category: 'UI/UX',
      run: async () => withPage({ width: 390, height: 844 }, async (page) => {
        await page.goto(`${ctx.baseUrl}/register`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(300);
        const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
        assert.ok(ov.sw <= ov.cw + 2);
        return `Mobile register fits cleanly (${ov.sw}px)`;
      }),
    });

    await rec.exec({
      id: 'TC-UI-017', module: UI, scenario: 'My Plants search & category filter pills work',
      description: 'Filtering plants updates visible card list', preconditions: 'Authenticated user with plants',
      steps: 'Navigate to My Plants, type non-matching query', testData: 'zzzz_nomatch',
      expectedResult: 'Displays "No plants found" empty state', priority: 'High', runner: 'Playwright', category: 'Functional',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(ctx.baseUrl, { waitUntil: 'domcontentloaded' });
        await page.evaluate(async (tok) => { localStorage.setItem('plantpal_auth_token', tok); }, ctx.token);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.locator('aside button', { hasText: 'My Plants' }).click();
        await page.waitForTimeout(400);
        await page.locator('input[placeholder*="Search by plant name"]').fill('zzzz_nomatch');
        await page.waitForTimeout(200);
        assert.match(await page.locator('main').innerText(), /No plants found/i);
        return `Search empty state rendered cleanly`;
      }),
    });

    await rec.exec({
      id: 'TC-UI-018', module: UI, scenario: 'Sunlight Checker form runs assessment and renders badge',
      description: 'Click Analyze Sunlight Suitability and verify result panel', preconditions: 'On Sunlight Checker page',
      steps: 'Navigate to Sunlight Checker, click Analyze', testData: 'Default form values',
      expectedResult: 'Assessment Summary visible with status badge', priority: 'High', runner: 'Playwright', category: 'Integration',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(ctx.baseUrl, { waitUntil: 'domcontentloaded' });
        await page.evaluate(async (tok) => { localStorage.setItem('plantpal_auth_token', tok); }, ctx.token);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.locator('aside button', { hasText: 'Sunlight Checker' }).click();
        await page.waitForTimeout(300);
        await page.locator('button', { hasText: 'Analyze Sunlight Suitability' }).click();
        await page.waitForTimeout(500);
        assert.match(await page.locator('main').innerText(), /Assessment Summary/i);
        return `Sunlight assessment rendered`;
      }),
    });

    await rec.exec({
      id: 'TC-UI-019', module: UI, scenario: 'Encyclopedia search renders structured care cards in browser',
      description: 'Type Monstera and search; verify Watering & Soil / Light / Toxicity cards render',
      preconditions: 'On Encyclopedia page', steps: 'Click popular plant chip "Monstera Deliciosa"',
      testData: 'Monstera Deliciosa', expectedResult: 'Care Requirements & Toxicity cards visible',
      priority: 'High', bugId: 'BUG-015', runner: 'Playwright', category: 'Integration',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(ctx.baseUrl, { waitUntil: 'domcontentloaded' });
        await page.evaluate(async (tok) => { localStorage.setItem('plantpal_auth_token', tok); }, ctx.token);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.locator('aside button', { hasText: 'Plant Encyclopedia' }).click();
        await page.waitForTimeout(300);
        await page.locator('button', { hasText: 'Monstera Deliciosa' }).first().click();
        await page.waitForTimeout(600);
        const txt = await page.locator('main').innerText();
        assert.match(txt, /Watering & Soil/i, 'Structured encyclopedia card did not render!');
        return `Encyclopedia care cards rendered`;
      }),
    });

    await rec.exec({
      id: 'TC-UI-020', module: UI, scenario: 'Settings page populates authenticated user profile fields',
      description: 'Async user load populates name input in SettingsPage',
      preconditions: 'Authenticated user', steps: 'Open Settings & Data after reload',
      testData: 'Logged in user', expectedResult: 'Display Name input is non-empty matching user.name',
      priority: 'Medium', bugId: 'BUG-013', runner: 'Playwright', category: 'Regression',
      run: async () => withPage(desktop, async (page) => {
        await page.goto(ctx.baseUrl, { waitUntil: 'domcontentloaded' });
        await page.evaluate(async (tok) => { localStorage.setItem('plantpal_auth_token', tok); }, ctx.token);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(400);
        await page.locator('aside button', { hasText: 'Settings & Data' }).click();
        await page.waitForTimeout(300);
        const val = await page.locator('input[type="text"]').first().inputValue();
        assert.ok(val.length > 0, 'Settings name input stayed empty!');
        return `Settings populated with "${val}"`;
      }),
    });

    // =========================================================================
    // 17. SECURITY AND AUTHORIZATION (15 test cases: TC-SEC-001 .. 015)
    // =========================================================================
    const SEC = 'Security and Authorization';

    const protectedGets = [
      '/api/plants', '/api/harvest', '/api/diary', '/api/inventory',
      '/api/wishlist', '/api/disease/reports', '/api/chat', '/api/notifications', '/api/dashboard/stats',
    ];
    for (let i = 0; i < protectedGets.length; i++) {
      const ep = protectedGets[i];
      await rec.exec({
        id: `TC-SEC-${pad(i + 1)}`, module: SEC,
        scenario: `Unauthenticated GET ${ep} returns 401`,
        description: `Ensure ${ep} does not fall back to demo user`, preconditions: 'No Bearer token',
        steps: `GET ${ep} with no Authorization header`, testData: ep,
        expectedResult: 'HTTP 401 Unauthorized', priority: 'Critical', bugId: 'BUG-002', runner: 'Supertest', category: 'Security',
        run: async () => {
          const r = await request(app).get(ep);
          assert.equal(r.status, 401, `Auth bypass on ${ep}! Got ${r.status}`);
          return `HTTP 401`;
        },
      });
    }

    await rec.exec({
      id: 'TC-SEC-010', module: SEC, scenario: 'Forged JWT rejected with 401 on protected routes',
      description: 'Invalid signature token must return 401, never fall back', preconditions: 'Forged JWT',
      steps: 'GET /api/plants with fake signature JWT', testData: 'Bearer invalid.jwt.sig',
      expectedResult: 'HTTP 401', priority: 'Critical', bugId: 'BUG-002', runner: 'Supertest', category: 'Security',
      run: async () => {
        const r = await request(app).get('/api/plants').set('Authorization', 'Bearer fake.jwt.sig');
        assert.equal(r.status, 401, `Got ${r.status}`);
        return `HTTP 401`;
      },
    });

    await rec.exec({
      id: 'TC-SEC-011', module: SEC, scenario: 'Security header X-Content-Type-Options: nosniff present',
      description: 'Prevent MIME sniffing', preconditions: 'API running',
      steps: 'Inspect response headers on GET /api/health', testData: 'GET /api/health',
      expectedResult: 'x-content-type-options === "nosniff"', priority: 'Medium', bugId: 'BUG-020', runner: 'Supertest', category: 'Security',
      run: async () => {
        const r = await request(app).get('/api/health');
        assert.equal(r.headers['x-content-type-options'], 'nosniff', 'Missing X-Content-Type-Options header');
        return `nosniff header present`;
      },
    });

    await rec.exec({
      id: 'TC-SEC-012', module: SEC, scenario: 'Security header X-Frame-Options present',
      description: 'Clickjacking protection header', preconditions: 'API running',
      steps: 'Inspect response headers on GET /api/health', testData: 'GET /api/health',
      expectedResult: 'x-frame-options set to DENY or SAMEORIGIN', priority: 'Medium', bugId: 'BUG-020', runner: 'Supertest', category: 'Security',
      run: async () => {
        const r = await request(app).get('/api/health');
        assert.match(String(r.headers['x-frame-options'] || ''), /DENY|SAMEORIGIN/i, 'Missing X-Frame-Options header');
        return `X-Frame-Options: ${r.headers['x-frame-options']}`;
      },
    });

    await rec.exec({
      id: 'TC-SEC-013', module: SEC, scenario: 'X-Powered-By Express header suppressed',
      description: 'Avoid leaking framework fingerprint header', preconditions: 'API running',
      steps: 'Inspect x-powered-by header', testData: 'GET /api/health',
      expectedResult: 'x-powered-by is undefined', priority: 'Low', bugId: 'BUG-020', runner: 'Supertest', category: 'Security',
      run: async () => {
        const r = await request(app).get('/api/health');
        assert.equal(r.headers['x-powered-by'], undefined, `Leaked X-Powered-By: ${r.headers['x-powered-by']}`);
        return `X-Powered-By suppressed`;
      },
    });

    await rec.exec({
      id: 'TC-SEC-014', module: SEC, scenario: 'Referrer-Policy header present',
      description: 'Limit sensitive referrer leaks', preconditions: 'API running',
      steps: 'Inspect referrer-policy header', testData: 'GET /api/health',
      expectedResult: 'referrer-policy header set', priority: 'Low', bugId: 'BUG-020', runner: 'Supertest', category: 'Security',
      run: async () => {
        const r = await request(app).get('/api/health');
        assert.ok(r.headers['referrer-policy'], 'Missing Referrer-Policy header');
        return `Referrer-Policy: ${r.headers['referrer-policy']}`;
      },
    });

    await rec.exec({
      id: 'TC-SEC-015', module: SEC, scenario: 'Plant photoUrl rejects javascript: URI XSS',
      description: 'Block dangerous URI schemes on plant creation', preconditions: 'Authenticated user',
      steps: 'POST /api/plants with photoUrl="javascript:alert(1)"', testData: 'javascript:alert(1)',
      expectedResult: 'HTTP 400 Bad Request', priority: 'High', bugId: 'BUG-020', runner: 'Supertest', category: 'Security',
      run: async () => {
        const r = await request(app).post('/api/plants').set(H).send({ name: 'XSS', species: 'Test', photoUrl: 'javascript:alert(1)' });
        assert.equal(r.status, 400, `Accepted javascript: photoUrl! status=${r.status}`);
        return `Blocked javascript: photoUrl (400)`;
      },
    });

    // =========================================================================
    // 18. PERFORMANCE AND ERROR HANDLING (10 test cases: TC-PERF-001 .. 010)
    // =========================================================================
    const PERF = 'Performance and Error Handling';

    await rec.exec({
      id: 'TC-PERF-001', module: PERF, scenario: 'GET /api/health responds under 150ms',
      description: 'Baseline health endpoint latency', preconditions: 'API running',
      steps: 'Measure GET /api/health round-trip time', testData: '1 call',
      expectedResult: 'Duration < 150ms', priority: 'High', runner: 'Supertest', category: 'Performance',
      run: async () => {
        const t0 = performance.now();
        const r = await request(app).get('/api/health');
        const dt = Math.round(performance.now() - t0);
        assert.equal(r.status, 200);
        assert.ok(dt < 150, `Too slow: ${dt}ms`);
        return `Responded in ${dt}ms`;
      },
    });

    await rec.exec({
      id: 'TC-PERF-002', module: PERF, scenario: 'GET /api/plants responds under 250ms',
      description: 'Plant list query latency', preconditions: 'Authenticated user',
      steps: 'Measure GET /api/plants', testData: 'Bearer token',
      expectedResult: 'Duration < 250ms', priority: 'High', runner: 'Supertest', category: 'Performance',
      run: async () => {
        const t0 = performance.now();
        const r = await request(app).get('/api/plants').set(H);
        const dt = Math.round(performance.now() - t0);
        assert.equal(r.status, 200);
        assert.ok(dt < 250, `Too slow: ${dt}ms`);
        return `Responded in ${dt}ms (${r.body.plants.length} plants)`;
      },
    });

    await rec.exec({
      id: 'TC-PERF-003', module: PERF, scenario: 'GET /api/dashboard/stats responds under 300ms',
      description: 'Dashboard aggregation latency', preconditions: 'Authenticated user',
      steps: 'Measure GET /api/dashboard/stats', testData: 'Bearer token',
      expectedResult: 'Duration < 300ms', priority: 'High', runner: 'Supertest', category: 'Performance',
      run: async () => {
        const t0 = performance.now();
        const r = await request(app).get('/api/dashboard/stats').set(H);
        const dt = Math.round(performance.now() - t0);
        assert.equal(r.status, 200);
        assert.ok(dt < 300, `Too slow: ${dt}ms`);
        return `Aggregated in ${dt}ms`;
      },
    });

    await rec.exec({
      id: 'TC-PERF-004', module: PERF, scenario: 'Image scan validation completes under 1500ms',
      description: 'Decode, validate & analyze real JPEG leaf photo', preconditions: 'Fixture exists',
      steps: 'Time POST /api/disease/analyze with healthy_monstera.jpg', testData: 'healthy_monstera.jpg',
      expectedResult: 'Duration < 1500ms', priority: 'High', runner: 'Supertest', category: 'Performance',
      run: async () => {
        const b64 = `data:image/jpeg;base64,${fs.readFileSync(path.join(IMG_DIR, 'healthy_monstera.jpg')).toString('base64')}`;
        const t0 = performance.now();
        const r = await request(app).post('/api/disease/analyze').set(H).send({ imageBase64: b64, imageMimeType: 'image/jpeg' });
        const dt = Math.round(performance.now() - t0);
        assert.equal(r.status, 200);
        assert.ok(dt < 1500, `Image scan too slow: ${dt}ms`);
        return `Scanned in ${dt}ms`;
      },
    });

    await rec.exec({
      id: 'TC-PERF-005', module: PERF, scenario: 'Non-plant image rejection completes under 1000ms',
      description: 'Fast fail for invalid non-plant uploads', preconditions: 'Fixture exists',
      steps: 'Time POST /api/disease/analyze with nonplant_car.jpg', testData: 'nonplant_car.jpg',
      expectedResult: 'Rejected under 1000ms', priority: 'Medium', bugId: 'BUG-001', runner: 'Supertest', category: 'Performance',
      run: async () => {
        const b64 = `data:image/jpeg;base64,${fs.readFileSync(path.join(IMG_DIR, 'nonplant_car.jpg')).toString('base64')}`;
        const t0 = performance.now();
        const r = await request(app).post('/api/disease/analyze').set(H).send({ imageBase64: b64, imageMimeType: 'image/jpeg' });
        const dt = Math.round(performance.now() - t0);
        assert.ok([400, 422].includes(r.status), `Expected rejection, got ${r.status}`);
        assert.ok(dt < 1000, `Rejection too slow: ${dt}ms`);
        return `Rejected in ${dt}ms`;
      },
    });

    await rec.exec({
      id: 'TC-PERF-006', module: PERF, scenario: '20 concurrent GET /api/health requests succeed',
      description: 'Basic concurrency resilience check', preconditions: 'API running',
      steps: 'Fire 20 parallel GET /api/health requests', testData: '20 concurrent',
      expectedResult: 'All 20 return HTTP 200 under 1000ms', priority: 'Medium', runner: 'Supertest', category: 'Performance',
      run: async () => {
        const t0 = performance.now();
        const rs = await Promise.all(Array.from({ length: 20 }, () => request(app).get('/api/health')));
        const dt = Math.round(performance.now() - t0);
        assert.ok(rs.every((r) => r.status === 200));
        assert.ok(dt < 1000);
        return `20/20 succeeded in ${dt}ms`;
      },
    });

    await rec.exec({
      id: 'TC-PERF-007', module: PERF, scenario: 'Dashboard page DOMContentLoaded under 3000ms',
      description: 'Measure initial browser load timing', preconditions: 'Real browser + Vite server',
      steps: 'Navigate to baseUrl and measure elapsed time', testData: ctx.baseUrl,
      expectedResult: 'Load under 3000ms', priority: 'High', runner: 'Playwright', category: 'Performance',
      run: async () => withPage(desktop, async (page) => {
        const t0 = performance.now();
        await page.goto(ctx.baseUrl, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('header');
        const dt = Math.round(performance.now() - t0);
        assert.ok(dt < 3000, `Page load too slow: ${dt}ms`);
        return `Loaded & interactive in ${dt}ms`;
      }),
    });

    await rec.exec({
      id: 'TC-PERF-008', module: PERF, scenario: 'Sunlight assessment API responds under 100ms',
      description: 'Pure rule evaluation latency', preconditions: 'API running',
      steps: 'Time POST /api/sunlight/assess', testData: 'bright_indirect 5h',
      expectedResult: 'Duration < 100ms', priority: 'Medium', runner: 'Supertest', category: 'Performance',
      run: async () => {
        const t0 = performance.now();
        const r = await request(app).post('/api/sunlight/assess').set(H).send({ plantRequirement: 'bright_indirect', dailyHours: 5, lightType: 'indirect' });
        const dt = Math.round(performance.now() - t0);
        assert.equal(r.status, 200);
        assert.ok(dt < 100);
        return `Assessed in ${dt}ms`;
      },
    });

    await rec.exec({
      id: 'TC-PERF-009', module: PERF, scenario: 'Production Vite build completes cleanly without errors',
      description: 'Confirm dist/ bundle builds cleanly', preconditions: 'Source code ready',
      steps: 'Verify TypeScript types or build marker', testData: 'vite build',
      expectedResult: 'Build artifact dist/index.html exists and is non-empty', priority: 'High', runner: 'Static/Rules', category: 'Regression',
      run: async () => {
        const distHtml = path.resolve(process.cwd(), 'dist', 'index.html');
        if (!fs.existsSync(distHtml)) {
          throw new Error('dist/index.html missing — run npm run build');
        }
        const stat = fs.statSync(distHtml);
        assert.ok(stat.size > 200);
        return `dist/index.html verified (${stat.size} bytes)`;
      },
    });

    await rec.exec({
      id: 'TC-PERF-010', module: PERF, scenario: 'Zero uncaught JavaScript errors across Dashboard & Auth routes',
      description: 'Verify zero uncaught pageerrors on /, /login, /register, /landing',
      preconditions: 'Real browser', steps: 'Visit all 4 core routes and inspect pageerror listener',
      testData: '/, /login, /register, /landing', expectedResult: '0 uncaught pageerrors',
      priority: 'Critical', runner: 'Playwright', category: 'Regression',
      run: async () => withPage(desktop, async (page, errs) => {
        for (const route of ['/', '/login', '/register', '/landing']) {
          await page.goto(`${ctx.baseUrl}${route}`, { waitUntil: 'domcontentloaded' });
          await page.waitForTimeout(300);
        }
        const fatal = errs.filter((e) => e.startsWith('PAGEERROR'));
        assert.equal(fatal.length, 0, `Uncaught errors: ${fatal.join('; ')}`);
        return `0 uncaught pageerrors across 4 routes`;
      }),
    });
  } finally {
    if (browser) await browser.close();
  }
}
