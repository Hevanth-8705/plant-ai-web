import fs from 'fs';
import path from 'path';
import http from 'http';
import express from 'express';
import request from 'supertest';

// MUST set isolated store path BEFORE importing server/app.ts
const TEST_STORE_FILE = path.resolve(process.cwd(), 'test', '.tmp', `plantpal_test_store_${Date.now()}.json`);
process.env.PLANTPAL_DATA_FILE = TEST_STORE_FILE;

import { SuiteRecorder } from './runner.ts';
import { TOTAL_EXPECTED_CASES, MODULE_QUOTAS } from './types.ts';

async function main() {
  const { createApp } = await import('../../server/app.ts');
  const { runAuthProfileSuite } = await import('./cases_auth_profile.ts');
  const { runAiScanningSuite } = await import('./cases_ai_scanning.ts');
  const { runCareTrackingSuite } = await import('./cases_care_tracking.ts');
  const { runSystemSecPerfSuite } = await import('./cases_system_sec_perf.ts');
  const outArg = process.argv[2] || 'baseline';
  const outFile = path.resolve(process.cwd(), 'test', 'reports', `${outArg}_results.json`);

  const app = createApp();
  const jwtSecret = process.env.JWT_SECRET || 'plantpal_super_secure_jwt_secret_change_in_production';

  // Mount Vite middleware or dist static for Playwright E2E tests
  const distPath = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(path.join(distPath, 'index.html'))) {
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as any;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  console.log(`Test server listening at ${baseUrl}`);

  const rec = new SuiteRecorder();

  try {
    // 1. Auth, Login, Profile (100 cases)
    await runAuthProfileSuite(rec, app, { jwtSecret });

    // Create a shared authenticated user for modules 4-18
    const qaEmail = `qa.master.${Date.now()}@plantpal-test.io`;
    const regRes = await request(app).post('/api/auth/register').send({
      name: 'QA Master',
      email: qaEmail,
      password: 'QaMasterPassword1!',
      gardenType: 'QA Greenhouse',
    });
    const token = regRes.body.token;
    const userId = regRes.body.user.id;
    const plantsRes = await request(app).get('/api/plants').set('Authorization', `Bearer ${token}`);
    const plantId = plantsRes.body.plants[0].id;

    // 2. AI Scanning, Plant ID, Disease Detection (130 cases)
    await runAiScanningSuite(rec, app, { token, plantId });

    // 3. Watering, Fertilizer, Harvest, Growth, Sunlight, Diary (150 cases)
    await runCareTrackingSuite(rec, app, { token, userId });

    // 4. Dashboard, DB/Firebase, API, UI/UX, Security, Performance (120 cases)
    await runSystemSecPerfSuite(rec, app, { token, userId, baseUrl, jwtSecret });
  } finally {
    server.close();
    // Clean up temp store file
    try {
      if (fs.existsSync(TEST_STORE_FILE)) fs.unlinkSync(TEST_STORE_FILE);
    } catch {}
  }

  rec.save(outFile);

  const passed = rec.results.filter((r) => r.status === 'PASS').length;
  const failed = rec.results.filter((r) => r.status === 'FAIL').length;
  const blocked = rec.results.filter((r) => r.status === 'BLOCKED').length;

  console.log('\n========================================');
  console.log(`PLANTPAL 500-TEST SUITE (${outArg.toUpperCase()})`);
  console.log(`Total: ${rec.results.length} / ${TOTAL_EXPECTED_CASES}`);
  console.log(`PASS: ${passed} | FAIL: ${failed} | BLOCKED: ${blocked}`);
  console.log(`Saved to: ${outFile}`);
  console.log('========================================\n');

  for (const q of MODULE_QUOTAS) {
    const modRows = rec.results.filter((r) => r.module === q.module);
    const p = modRows.filter((r) => r.status === 'PASS').length;
    const f = modRows.filter((r) => r.status === 'FAIL').length;
    const b = modRows.filter((r) => r.status === 'BLOCKED').length;
    console.log(`  ${q.module.padEnd(35)} ${String(modRows.length).padStart(3)}/${q.count}  PASS=${p} FAIL=${f} BLOCKED=${b}`);
  }
}

main().catch((err) => {
  console.error('Fatal suite error:', err);
  process.exit(1);
});
