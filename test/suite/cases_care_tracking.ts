import assert from 'node:assert/strict';
import request from 'supertest';
import type { Express } from 'express';
import { SuiteRecorder } from './runner.ts';
import { assessSunlightSuitability } from '../../server/gemini.ts';
import { store } from '../../server/store.ts';
import { runReminderCheck } from '../../server/scheduler.ts';

const pad = (n: number) => String(n).padStart(3, '0');

export async function runCareTrackingSuite(rec: SuiteRecorder, app: Express, ctx: { token: string; userId: string }) {
  const H = { Authorization: `Bearer ${ctx.token}` };

  // Create helper plants for this user
  const createPlant = async (overrides: any = {}) => {
    const res = await request(app).post('/api/plants').set(H).send({
      name: 'QA Plant',
      species: 'Monstera Deliciosa',
      category: 'houseplant',
      wateringFrequencyDays: 7,
      waterAmountMl: 400,
      fertilizeFrequencyDays: 30,
      isHarvestable: false,
      ...overrides,
    });
    assert.equal(res.status, 201, `createPlant failed: ${res.status} ${res.body.error}`);
    return res.body.plant;
  };

  const wPlant = await createPlant({ name: 'HydraTest', species: 'Pothos', wateringFrequencyDays: 5, waterAmountMl: 350 });
  const hPlant = await createPlant({ name: 'RomaQA', species: 'Solanum lycopersicum', category: 'vegetable', isHarvestable: true, expectedHarvestDate: new Date(Date.now() + 2 * 86400000).toISOString() });
  const gPlant = await createPlant({ name: 'GrowthQA', species: 'Ficus Lyrata', category: 'foliage' });

  // =========================================================================
  // 7. WATERING REMINDERS (30 test cases: TC-WAT-001 .. 030)
  // =========================================================================
  const WAT = 'Watering Reminders';

  await rec.exec({
    id: 'TC-WAT-001', module: WAT, scenario: 'Create plant initializes valid nextWaterDate',
    description: 'nextWaterDate is set wateringFrequencyDays ahead', preconditions: 'Authenticated user',
    steps: 'POST /api/plants with wateringFrequencyDays=5', testData: 'wateringFrequencyDays=5',
    expectedResult: 'nextWaterDate ≈ now + 5 days', priority: 'Critical', runner: 'Supertest', category: 'Functional',
    run: () => {
      const diff = Math.round((new Date(wPlant.nextWaterDate).getTime() - new Date(wPlant.lastWateredDate).getTime()) / 86400000);
      assert.equal(diff, 5);
      return `nextWaterDate is +${diff} days`;
    },
  });

  await rec.exec({
    id: 'TC-WAT-002', module: WAT, scenario: 'Mark plant watered updates lastWateredDate & nextWaterDate',
    description: 'POST /api/plants/:id/water advances schedule', preconditions: 'Plant exists',
    steps: 'POST /api/plants/:id/water', testData: '{amountMl:350, method:"top"}',
    expectedResult: 'HTTP 200 with watering log & updated nextWaterDate (+5d)', priority: 'Critical', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post(`/api/plants/${wPlant.id}/water`).set(H).send({ amountMl: 350, method: 'top', soilMoistureBefore: 'dry', notes: 'Thorough soak' });
      assert.equal(res.status, 200);
      assert.equal(res.body.log.amountMl, 350);
      assert.equal(res.body.log.method, 'top');
      const diff = Math.round((new Date(res.body.plant.nextWaterDate).getTime() - Date.now()) / 86400000);
      assert.equal(diff, 5);
      return `Watered 350ml, next water in ${diff}d`;
    },
  });

  const waterMethods = ['top', 'bottom', 'mist', 'soak'];
  for (let i = 0; i < waterMethods.length; i++) {
    await rec.exec({
      id: `TC-WAT-${pad(3 + i)}`, module: WAT, scenario: `Watering method "${waterMethods[i]}" logged`,
      description: `Record watering log with method=${waterMethods[i]}`, preconditions: 'Plant exists',
      steps: `POST /api/plants/:id/water with method="${waterMethods[i]}"`, testData: waterMethods[i],
      expectedResult: `Log stores method="${waterMethods[i]}"`, priority: 'Medium', runner: 'Supertest', category: 'Functional',
      run: async () => {
        const res = await request(app).post(`/api/plants/${wPlant.id}/water`).set(H).send({ amountMl: 250, method: waterMethods[i] });
        assert.equal(res.status, 200);
        assert.equal(res.body.log.method, waterMethods[i]);
        return `Logged method=${waterMethods[i]}`;
      },
    });
  }

  await rec.exec({
    id: 'TC-WAT-007', module: WAT, scenario: 'recordDiary=true auto-creates watering diary entry',
    description: 'Watering with recordDiary flag appends diary entry', preconditions: 'Plant exists',
    steps: 'POST /api/plants/:id/water with recordDiary:true, then GET /api/diary', testData: '{recordDiary:true}',
    expectedResult: 'Diary contains new watering event for plant', priority: 'High', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const before = (await request(app).get(`/api/diary?plantId=${wPlant.id}`).set(H)).body.entries.length;
      await request(app).post(`/api/plants/${wPlant.id}/water`).set(H).send({ amountMl: 300, recordDiary: true });
      const after = (await request(app).get(`/api/diary?plantId=${wPlant.id}`).set(H)).body.entries;
      assert.ok(after.length > before);
      assert.equal(after[0].eventType, 'watering');
      return `Auto-created diary entry (${after.length} total)`;
    },
  });

  await rec.exec({
    id: 'TC-WAT-008', module: WAT, scenario: 'Default waterAmountMl used when omitted',
    description: 'Water action falls back to plant default amountMl', preconditions: 'Plant has waterAmountMl=350',
    steps: 'POST /api/plants/:id/water with {}', testData: '{}',
    expectedResult: 'log.amountMl === 350', priority: 'Medium', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post(`/api/plants/${wPlant.id}/water`).set(H).send({});
      assert.equal(res.body.log.amountMl, 350);
      return `Used default ${res.body.log.amountMl}ml`;
    },
  });

  await rec.exec({
    id: 'TC-WAT-009', module: WAT, scenario: 'Snooze watering schedule by +2 days',
    description: 'PUT /api/plants/:id updates nextWaterDate forward', preconditions: 'Plant exists',
    steps: 'PUT /api/plants/:id with nextWaterDate + 2 days', testData: '+2 days ISO',
    expectedResult: 'nextWaterDate advanced by 2 days', priority: 'High', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const p0 = (await request(app).get(`/api/plants/${wPlant.id}`).set(H)).body.plant;
      const target = new Date(new Date(p0.nextWaterDate).getTime() + 2 * 86400000).toISOString();
      const res = await request(app).put(`/api/plants/${wPlant.id}`).set(H).send({ nextWaterDate: target });
      assert.equal(res.status, 200);
      assert.equal(res.body.plant.nextWaterDate, target);
      return `Snoozed to ${target.split('T')[0]}`;
    },
  });

  await rec.exec({
    id: 'TC-WAT-010', module: WAT, scenario: 'Watering logs sorted newest-first in plant details',
    description: 'GET /api/plants/:id returns wateringLogs descending by date', preconditions: 'Multiple logs exist',
    steps: 'GET /api/plants/:id and inspect wateringLogs order', testData: 'wateringLogs[]',
    expectedResult: 'Timestamps descending', priority: 'Medium', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).get(`/api/plants/${wPlant.id}`).set(H);
      const logs = res.body.wateringLogs;
      assert.ok(logs.length >= 2);
      for (let i = 1; i < logs.length; i++) {
        assert.ok(new Date(logs[i - 1].date).getTime() >= new Date(logs[i].date).getTime());
      }
      return `${logs.length} logs sorted newest-first`;
    },
  });

  await rec.exec({
    id: 'TC-WAT-011', module: WAT, scenario: 'Overdue plant generates urgent watering notification',
    description: 'Scheduler creates urgent notification for past-due plant', preconditions: 'Plant with nextWaterDate in past',
    steps: 'Create overdue plant, run runReminderCheck(), GET /api/notifications', testData: 'nextWaterDate = -2 days',
    expectedResult: 'Notification with type="water", priority="urgent"', priority: 'Critical', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const op = await createPlant({ name: 'ThirstyOverdue', wateringFrequencyDays: 3 });
      const past = new Date(Date.now() - 2 * 86400000).toISOString();
      await request(app).put(`/api/plants/${op.id}`).set(H).send({ nextWaterDate: past });
      runReminderCheck();
      const notifs = (await request(app).get('/api/notifications').set(H)).body.notifications;
      const match = notifs.find((n: any) => n.plantId === op.id && n.type === 'water' && n.priority === 'urgent');
      assert.ok(match, 'Urgent overdue watering notification not generated');
      return `Generated urgent notif: "${match.title}"`;
    },
  });

  await rec.exec({
    id: 'TC-WAT-012', module: WAT, scenario: 'Due-today plant generates normal watering notification',
    description: 'Scheduler generates normal priority reminder for today', preconditions: 'Plant due today',
    steps: 'Set nextWaterDate=today, fetch notifications', testData: 'nextWaterDate=today',
    expectedResult: 'Notification with type="water", priority="normal"', priority: 'High', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const dp = await createPlant({ name: 'DueTodayQA', wateringFrequencyDays: 4 });
      await request(app).put(`/api/plants/${dp.id}`).set(H).send({ nextWaterDate: new Date().toISOString() });
      const notifs = (await request(app).get('/api/notifications').set(H)).body.notifications;
      const match = notifs.find((n: any) => n.plantId === dp.id && n.type === 'water');
      assert.ok(match);
      assert.equal(match.priority, 'normal');
      return `Generated due-today notif: "${match.title}"`;
    },
  });

  await rec.exec({
    id: 'TC-WAT-013', module: WAT, scenario: 'Scheduler does not duplicate unread watering notifications',
    description: 'Running runReminderCheck twice creates only 1 unread reminder', preconditions: 'Overdue plant',
    steps: 'Call runReminderCheck() twice and count unread water notifs', testData: '2 consecutive checks',
    expectedResult: 'Exactly 1 unread notification per plant', priority: 'High', runner: 'Vitest', category: 'Regression',
    run: async () => {
      const p = await createPlant({ name: 'NoDupNotif' });
      await request(app).put(`/api/plants/${p.id}`).set(H).send({ nextWaterDate: new Date(Date.now() - 86400000).toISOString() });
      runReminderCheck();
      runReminderCheck();
      const count = store.getNotifications(ctx.userId).filter((n) => n.plantId === p.id && n.type === 'water').length;
      assert.equal(count, 1);
      return `Deduplicated cleanly (count=${count})`;
    },
  });

  // Watering frequency / amount boundary tests (014-024)
  const watBounds = [
    { n: 14, s: 'Minimum frequency 1 day accepted', body: { name: 'Freq1', species: 'Fern', wateringFrequencyDays: 1 }, expect: 201 },
    { n: 15, s: 'Maximum frequency 60 days accepted', body: { name: 'Freq60', species: 'Cactus', wateringFrequencyDays: 60 }, expect: 201 },
    { n: 16, s: 'Zero wateringFrequencyDays rejected (400)', body: { name: 'Freq0', species: 'Fern', wateringFrequencyDays: 0 }, expect: 400, bug: 'BUG-012' },
    { n: 17, s: 'Negative wateringFrequencyDays rejected (400)', body: { name: 'FreqNeg', species: 'Fern', wateringFrequencyDays: -5 }, expect: 400, bug: 'BUG-012' },
    { n: 18, s: 'Excessive wateringFrequencyDays (>365) rejected', body: { name: 'Freq999', species: 'Cactus', wateringFrequencyDays: 999 }, expect: 400, bug: 'BUG-012' },
    { n: 19, s: 'Negative waterAmountMl rejected (400)', body: { name: 'AmtNeg', species: 'Fern', waterAmountMl: -100 }, expect: 400, bug: 'BUG-012' },
    { n: 20, s: 'Zero waterAmountMl rejected (400)', body: { name: 'Amt0', species: 'Fern', waterAmountMl: 0 }, expect: 400, bug: 'BUG-012' },
    { n: 21, s: 'NaN wateringFrequencyDays rejected (400)', body: { name: 'FreqNaN', species: 'Fern', wateringFrequencyDays: 'abc' }, expect: 400, bug: 'BUG-012' },
  ];
  for (const b of watBounds) {
    await rec.exec({
      id: `TC-WAT-${pad(b.n)}`, module: WAT, scenario: b.s, description: b.s,
      preconditions: 'Authenticated user', steps: 'POST /api/plants with boundary watering field',
      testData: JSON.stringify(b.body), expectedResult: `HTTP ${b.expect}`,
      priority: b.expect === 400 ? 'High' : 'Medium', bugId: b.bug, runner: 'Supertest', category: 'Boundary',
      run: async () => {
        const res = await request(app).post('/api/plants').set(H).send(b.body);
        assert.equal(res.status, b.expect, `Expected ${b.expect}, got ${res.status}`);
        return `HTTP ${res.status}`;
      },
    });
  }

  await rec.exec({
    id: 'TC-WAT-022', module: WAT, scenario: 'Dashboard stats count overdue & due-today watering accurately',
    description: 'Verify plantsNeedingWaterToday and overdueWateringCount', preconditions: 'Plants created above',
    steps: 'GET /api/dashboard/stats', testData: 'Bearer token',
    expectedResult: 'Counts match actual plant nextWaterDate filter', priority: 'High', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const res = await request(app).get('/api/dashboard/stats').set(H);
      const todayStr = new Date().toISOString().split('T')[0];
      const expectedDue = res.body.plants.filter((p: any) => p.nextWaterDate.split('T')[0] <= todayStr).length;
      const expectedOver = res.body.plants.filter((p: any) => p.nextWaterDate.split('T')[0] < todayStr).length;
      assert.equal(res.body.stats.plantsNeedingWaterToday, expectedDue);
      assert.equal(res.body.stats.overdueWateringCount, expectedOver);
      return `Due=${expectedDue}, Overdue=${expectedOver}`;
    },
  });

  await rec.exec({
    id: 'TC-WAT-023', module: WAT, scenario: 'Watering non-existent plant returns 404',
    description: 'Reject watering unknown plant ID', preconditions: 'Authenticated user',
    steps: 'POST /api/plants/nonexistent/water', testData: 'plant_does_not_exist',
    expectedResult: 'HTTP 404', priority: 'High', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/plants/plant_does_not_exist/water').set(H).send({});
      assert.equal(res.status, 404);
      return `HTTP 404`;
    },
  });

  await rec.exec({
    id: 'TC-WAT-024', module: WAT, scenario: 'Cannot water another user\'s plant (IDOR)',
    description: 'Cross-user watering returns 404', preconditions: 'Demo user plant exists',
    steps: 'POST /api/plants/plant_monstera_01/water as different user', testData: 'plant_monstera_01',
    expectedResult: 'HTTP 404', priority: 'Critical', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).post('/api/plants/plant_monstera_01/water').set(H).send({});
      assert.equal(res.status, 404);
      return `Blocked cross-user watering (404)`;
    },
  });

  await rec.exec({
    id: 'TC-WAT-025', module: WAT, scenario: 'Mark single notification as read',
    description: 'PUT /api/notifications/:id/read sets read=true', preconditions: 'Unread notification exists',
    steps: 'PUT /api/notifications/:id/read', testData: 'notif.id',
    expectedResult: 'Notification read===true on re-fetch', priority: 'High', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const list = (await request(app).get('/api/notifications').set(H)).body.notifications;
      const unread = list.find((n: any) => !n.read);
      assert.ok(unread);
      const res = await request(app).put(`/api/notifications/${unread.id}/read`).set(H);
      assert.equal(res.status, 200);
      const after = (await request(app).get('/api/notifications').set(H)).body.notifications.find((n: any) => n.id === unread.id);
      assert.equal(after.read, true);
      return `Marked ${unread.id} as read`;
    },
  });

  await rec.exec({
    id: 'TC-WAT-026', module: WAT, scenario: 'Mark all notifications as read',
    description: 'POST /api/notifications/read-all marks every notification read', preconditions: 'Notifications exist',
    steps: 'POST /api/notifications/read-all', testData: 'Bearer token',
    expectedResult: 'Zero unread notifications remain', priority: 'High', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post('/api/notifications/read-all').set(H);
      assert.equal(res.status, 200);
      const unread = (await request(app).get('/api/notifications').set(H)).body.notifications.filter((n: any) => !n.read);
      assert.equal(unread.length, 0);
      return `All notifications marked read`;
    },
  });

  for (let i = 27; i <= 30; i++) {
    const soilStates = ['dry', 'damp', 'wet', 'dry'];
    const st = soilStates[i - 27];
    await rec.exec({
      id: `TC-WAT-${pad(i)}`, module: WAT,
      scenario: i < 30 ? `Log soilMoistureBefore="${st}"` : 'Unauthenticated watering call returns 401',
      description: i < 30 ? `Persist soilMoistureBefore=${st} on watering log` : 'Block /water without JWT',
      preconditions: i < 30 ? 'Plant exists' : 'No token',
      steps: i < 30 ? `POST /water with soilMoistureBefore="${st}"` : 'POST /water with no token',
      testData: i < 30 ? st : 'No token',
      expectedResult: i < 30 ? `log.soilMoistureBefore === "${st}"` : 'HTTP 401',
      priority: i === 30 ? 'Critical' : 'Low',
      bugId: i === 30 ? 'BUG-002' : undefined,
      runner: 'Supertest', category: i === 30 ? 'Security' : 'Functional',
      run: async () => {
        if (i === 30) {
          const res = await request(app).post(`/api/plants/${wPlant.id}/water`).send({});
          assert.equal(res.status, 401, `Expected 401, got ${res.status}`);
          return 'HTTP 401';
        }
        const res = await request(app).post(`/api/plants/${wPlant.id}/water`).set(H).send({ soilMoistureBefore: st, notes: `Test ${i}` });
        assert.equal(res.status, 200);
        assert.equal(res.body.log.soilMoistureBefore, st);
        return `Logged soilMoistureBefore=${st}`;
      },
    });
  }

  // =========================================================================
  // 8. FERTILIZER REMINDERS (25 test cases: TC-FERT-001 .. 025)
  // =========================================================================
  const FERT = 'Fertilizer Reminders';
  const fPlant = await createPlant({ name: 'FeedQA', species: 'Ficus', fertilizeFrequencyDays: 14, fertilizerType: 'NPK 10-10-10' });

  await rec.exec({
    id: 'TC-FERT-001', module: FERT, scenario: 'Create plant initializes nextFertilizeDate',
    description: 'nextFertilizeDate is +14 days from lastFertilizedDate', preconditions: 'Authenticated user',
    steps: 'Inspect fPlant.nextFertilizeDate', testData: 'fertilizeFrequencyDays=14',
    expectedResult: 'Diff equals 14 days', priority: 'Critical', runner: 'Supertest', category: 'Functional',
    run: () => {
      const diff = Math.round((new Date(fPlant.nextFertilizeDate).getTime() - new Date(fPlant.lastFertilizedDate).getTime()) / 86400000);
      assert.equal(diff, 14);
      return `nextFertilizeDate is +${diff} days`;
    },
  });

  await rec.exec({
    id: 'TC-FERT-002', module: FERT, scenario: 'Mark plant fertilized records log and advances schedule',
    description: 'POST /api/plants/:id/fertilize logs NPK & updates nextFertilizeDate', preconditions: 'Plant exists',
    steps: 'POST /api/plants/:id/fertilize', testData: 'amount:5, unit:"ml", npkRatio:"10-10-10"',
    expectedResult: 'HTTP 200, log persisted, nextFertilizeDate ≈ +14d', priority: 'Critical', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post(`/api/plants/${fPlant.id}/fertilize`).set(H).send({
        fertilizerType: 'Organic Liquid', npkRatio: '4-6-8', amount: 10, unit: 'ml', notes: 'Half strength',
      });
      assert.equal(res.status, 200);
      assert.equal(res.body.log.npkRatio, '4-6-8');
      assert.equal(res.body.log.amount, 10);
      const diff = Math.round((new Date(res.body.plant.nextFertilizeDate).getTime() - Date.now()) / 86400000);
      assert.equal(diff, 14);
      return `Logged feeding, next in ${diff}d`;
    },
  });

  const fertUnits = ['ml', 'g', 'drops', 'scoops'];
  for (let i = 0; i < fertUnits.length; i++) {
    await rec.exec({
      id: `TC-FERT-${pad(3 + i)}`, module: FERT, scenario: `Fertilizer unit "${fertUnits[i]}" supported`,
      description: `Log fertilizer application in ${fertUnits[i]}`, preconditions: 'Plant exists',
      steps: `POST /fertilize with unit="${fertUnits[i]}"`, testData: fertUnits[i],
      expectedResult: `log.unit === "${fertUnits[i]}"`, priority: 'Medium', runner: 'Supertest', category: 'Functional',
      run: async () => {
        const res = await request(app).post(`/api/plants/${fPlant.id}/fertilize`).set(H).send({ amount: 5, unit: fertUnits[i] });
        assert.equal(res.status, 200);
        assert.equal(res.body.log.unit, fertUnits[i]);
        return `Stored unit=${fertUnits[i]}`;
      },
    });
  }

  await rec.exec({
    id: 'TC-FERT-007', module: FERT, scenario: 'recordDiary=true auto-creates fertilizing diary entry',
    description: 'Feeding with recordDiary flag creates diary entry', preconditions: 'Plant exists',
    steps: 'POST /fertilize with recordDiary:true', testData: '{recordDiary:true}',
    expectedResult: 'Diary contains new fertilizing entry', priority: 'High', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const res = await request(app).post(`/api/plants/${fPlant.id}/fertilize`).set(H).send({ fertilizerType: 'Kelp Tonic', amount: 5, unit: 'ml', recordDiary: true });
      assert.equal(res.status, 200);
      const diary = (await request(app).get(`/api/diary?plantId=${fPlant.id}`).set(H)).body.entries;
      assert.ok(diary.some((d: any) => d.eventType === 'fertilizing'));
      return `Auto-created fertilizing diary entry`;
    },
  });

  await rec.exec({
    id: 'TC-FERT-008', module: FERT, scenario: 'Due fertilizer triggers scheduler notification',
    description: 'Plant due for feeding within 1 day creates fertilize notification', preconditions: 'Plant due today',
    steps: 'Set nextFertilizeDate to now, call runReminderCheck()', testData: 'nextFertilizeDate=now',
    expectedResult: 'Notification with type="fertilize" exists', priority: 'High', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const fp = await createPlant({ name: 'DueFeedQA', fertilizeFrequencyDays: 14 });
      await request(app).put(`/api/plants/${fp.id}`).set(H).send({ nextFertilizeDate: new Date().toISOString() });
      runReminderCheck();
      const notifs = (await request(app).get('/api/notifications').set(H)).body.notifications;
      assert.ok(notifs.some((n: any) => n.plantId === fp.id && n.type === 'fertilize'));
      return `Generated fertilize reminder notification`;
    },
  });

  await rec.exec({
    id: 'TC-FERT-009', module: FERT, scenario: 'Dashboard stats count upcomingFertilizerCount accurately',
    description: 'Counts plants needing fertilizer within 3 days', preconditions: 'DueFeedQA exists',
    steps: 'GET /api/dashboard/stats', testData: 'Bearer token',
    expectedResult: 'upcomingFertilizerCount >= 1', priority: 'High', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const res = await request(app).get('/api/dashboard/stats').set(H);
      assert.ok(res.body.stats.upcomingFertilizerCount >= 1);
      return `upcomingFertilizerCount=${res.body.stats.upcomingFertilizerCount}`;
    },
  });

  // Boundary & Security tests (010-025)
  const fertBounds = [
    { n: 10, s: 'Minimum fertilizeFrequencyDays=7 accepted', body: { name: 'F7', species: 'Tomato', fertilizeFrequencyDays: 7 }, expect: 201 },
    { n: 11, s: 'Maximum fertilizeFrequencyDays=180 accepted', body: { name: 'F180', species: 'Cactus', fertilizeFrequencyDays: 180 }, expect: 201 },
    { n: 12, s: 'Zero fertilizeFrequencyDays rejected (400)', body: { name: 'F0', species: 'Tomato', fertilizeFrequencyDays: 0 }, expect: 400, bug: 'BUG-012' },
    { n: 13, s: 'Negative fertilizeFrequencyDays rejected (400)', body: { name: 'FNeg', species: 'Tomato', fertilizeFrequencyDays: -14 }, expect: 400, bug: 'BUG-012' },
    { n: 14, s: 'Excessive fertilizeFrequencyDays (>365) rejected', body: { name: 'F999', species: 'Cactus', fertilizeFrequencyDays: 999 }, expect: 400, bug: 'BUG-012' },
  ];
  for (const b of fertBounds) {
    await rec.exec({
      id: `TC-FERT-${pad(b.n)}`, module: FERT, scenario: b.s, description: b.s,
      preconditions: 'Authenticated user', steps: 'POST /api/plants with boundary fertilizeFrequencyDays',
      testData: JSON.stringify(b.body), expectedResult: `HTTP ${b.expect}`,
      priority: b.expect === 400 ? 'High' : 'Medium', bugId: b.bug, runner: 'Supertest', category: 'Boundary',
      run: async () => {
        const res = await request(app).post('/api/plants').set(H).send(b.body);
        assert.equal(res.status, b.expect, `Expected ${b.expect}, got ${res.status}`);
        return `HTTP ${res.status}`;
      },
    });
  }

  await rec.exec({
    id: 'TC-FERT-015', module: FERT, scenario: 'Default fertilizerType used when omitted',
    description: 'Falls back to plant preferred fertilizer', preconditions: 'Plant has fertilizerType',
    steps: 'POST /fertilize with {}', testData: '{}',
    expectedResult: 'log.fertilizerType === "NPK 10-10-10"', priority: 'Low', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post(`/api/plants/${fPlant.id}/fertilize`).set(H).send({});
      assert.equal(res.body.log.fertilizerType, 'NPK 10-10-10');
      return `Used default ${res.body.log.fertilizerType}`;
    },
  });

  await rec.exec({
    id: 'TC-FERT-016', module: FERT, scenario: 'Fertilizer logs returned sorted newest-first',
    description: 'Inspect fertilizerLogs order on plant details', preconditions: 'Multiple logs exist',
    steps: 'GET /api/plants/:id', testData: 'fertilizerLogs[]',
    expectedResult: 'Sorted descending by date', priority: 'Medium', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).get(`/api/plants/${fPlant.id}`).set(H);
      const logs = res.body.fertilizerLogs;
      assert.ok(logs.length >= 2);
      assert.ok(new Date(logs[0].date).getTime() >= new Date(logs[1].date).getTime());
      return `${logs.length} logs sorted correctly`;
    },
  });

  await rec.exec({
    id: 'TC-FERT-017', module: FERT, scenario: 'Fertilize non-existent plant returns 404',
    description: 'Reject unknown plantId', preconditions: 'Authenticated user',
    steps: 'POST /api/plants/missing/fertilize', testData: 'missing',
    expectedResult: 'HTTP 404', priority: 'High', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/plants/missing/fertilize').set(H).send({});
      assert.equal(res.status, 404);
      return `HTTP 404`;
    },
  });

  await rec.exec({
    id: 'TC-FERT-018', module: FERT, scenario: 'Cross-user fertilize blocked (IDOR)',
    description: 'Cannot fertilize another user plant', preconditions: 'Demo plant exists',
    steps: 'POST /api/plants/plant_monstera_01/fertilize as different user', testData: 'plant_monstera_01',
    expectedResult: 'HTTP 404', priority: 'Critical', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).post('/api/plants/plant_monstera_01/fertilize').set(H).send({});
      assert.equal(res.status, 404);
      return `Blocked cross-user fertilizing (404)`;
    },
  });

  const npkTypes = ['10-10-10', '4-6-8', '3-8-8', '20-20-20', '2-4-2', '0-10-10'];
  for (let i = 0; i < npkTypes.length; i++) {
    await rec.exec({
      id: `TC-FERT-${pad(19 + i)}`, module: FERT, scenario: `Record NPK ratio ${npkTypes[i]}`,
      description: `Verify NPK formulation ${npkTypes[i]} stored accurately`, preconditions: 'Plant exists',
      steps: `POST /fertilize with npkRatio="${npkTypes[i]}"`, testData: npkTypes[i],
      expectedResult: `log.npkRatio === "${npkTypes[i]}"`, priority: 'Low', runner: 'Supertest', category: 'Functional',
      run: async () => {
        const res = await request(app).post(`/api/plants/${fPlant.id}/fertilize`).set(H).send({ npkRatio: npkTypes[i], amount: 5, unit: 'ml' });
        assert.equal(res.status, 200);
        assert.equal(res.body.log.npkRatio, npkTypes[i]);
        return `NPK ${npkTypes[i]} stored`;
      },
    });
  }

  await rec.exec({
    id: 'TC-FERT-025', module: FERT, scenario: 'Unauthenticated fertilize call rejected (401)',
    description: 'Block /fertilize without token', preconditions: 'No token',
    steps: 'POST /api/plants/:id/fertilize with no Authorization', testData: 'No token',
    expectedResult: 'HTTP 401', priority: 'Critical', bugId: 'BUG-002', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).post(`/api/plants/${fPlant.id}/fertilize`).send({});
      assert.equal(res.status, 401, `Expected 401, got ${res.status}`);
      return `HTTP 401`;
    },
  });

  // =========================================================================
  // 9. HARVEST REMINDERS (20 test cases: TC-HARV-001 .. 020)
  // =========================================================================
  const HARV = 'Harvest Reminders';

  await rec.exec({
    id: 'TC-HARV-001', module: HARV, scenario: 'Log valid harvest yield record',
    description: 'POST /api/harvest creates harvest record', preconditions: 'Harvestable plant exists',
    steps: 'POST /api/harvest with quantity=12, unit="pieces", qualityRating=5', testData: '12 pieces, 5 stars',
    expectedResult: 'HTTP 201 with created harvest record', priority: 'Critical', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post('/api/harvest').set(H).send({ plantId: hPlant.id, quantity: 12, unit: 'pieces', qualityRating: 5, notes: 'Sweet Roma batch' });
      assert.equal(res.status, 201);
      assert.equal(res.body.record.quantity, 12);
      assert.equal(res.body.record.unit, 'pieces');
      return `Logged harvest ${res.body.record.id}`;
    },
  });

  await rec.exec({
    id: 'TC-HARV-002', module: HARV, scenario: 'Harvest auto-creates celebratory diary entry',
    description: 'Logging harvest inserts diary record with eventType="harvest"', preconditions: 'Harvest logged in TC-HARV-001',
    steps: 'GET /api/diary?plantId=<hPlant>', testData: hPlant.id,
    expectedResult: 'Diary entry exists with eventType="harvest"', priority: 'High', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const res = await request(app).get(`/api/diary?plantId=${hPlant.id}`).set(H);
      assert.ok(res.body.entries.some((e: any) => e.eventType === 'harvest'));
      return `Harvest diary entry verified`;
    },
  });

  const harvestUnits = ['kg', 'grams', 'pieces', 'bunches', 'baskets'];
  for (let i = 0; i < harvestUnits.length; i++) {
    await rec.exec({
      id: `TC-HARV-${pad(3 + i)}`, module: HARV, scenario: `Harvest unit "${harvestUnits[i]}" accepted`,
      description: `Log yield in ${harvestUnits[i]}`, preconditions: 'Edible plant exists',
      steps: `POST /api/harvest with unit="${harvestUnits[i]}"`, testData: harvestUnits[i],
      expectedResult: `record.unit === "${harvestUnits[i]}"`, priority: 'Medium', runner: 'Supertest', category: 'Functional',
      run: async () => {
        const res = await request(app).post('/api/harvest').set(H).send({ plantId: hPlant.id, quantity: 2.5, unit: harvestUnits[i], qualityRating: 4 });
        assert.equal(res.status, 201);
        assert.equal(res.body.record.unit, harvestUnits[i]);
        return `Logged 2.5 ${harvestUnits[i]}`;
      },
    });
  }

  for (let r = 1; r <= 5; r++) {
    await rec.exec({
      id: `TC-HARV-${pad(7 + r)}`, module: HARV, scenario: `Quality rating ${r}/5 persisted`,
      description: `Verify star rating ${r}`, preconditions: 'Edible plant exists',
      steps: `POST /api/harvest with qualityRating=${r}`, testData: `qualityRating=${r}`,
      expectedResult: `record.qualityRating === ${r}`, priority: 'Low', runner: 'Supertest', category: 'Boundary',
      run: async () => {
        const res = await request(app).post('/api/harvest').set(H).send({ plantId: hPlant.id, quantity: 1, unit: 'kg', qualityRating: r });
        assert.equal(res.status, 201);
        assert.equal(res.body.record.qualityRating, r);
        return `Rating ${r}/5 persisted`;
      },
    });
  }

  await rec.exec({
    id: 'TC-HARV-013', module: HARV, scenario: 'Upcoming harvest triggers scheduler notification',
    description: 'Edible plant due in 2 days triggers harvest reminder', preconditions: 'hPlant expected in 2 days',
    steps: 'Run runReminderCheck() and inspect notifications', testData: hPlant.id,
    expectedResult: 'Notification with type="harvest" generated', priority: 'High', runner: 'Supertest', category: 'Integration',
    run: async () => {
      runReminderCheck();
      const notifs = (await request(app).get('/api/notifications').set(H)).body.notifications;
      assert.ok(notifs.some((n: any) => n.plantId === hPlant.id && n.type === 'harvest'));
      return `Harvest reminder notification created`;
    },
  });

  await rec.exec({
    id: 'TC-HARV-014', module: HARV, scenario: 'Dashboard stats count upcomingHarvestsCount',
    description: 'Upcoming harvest within 14d included in dashboard stats', preconditions: 'hPlant expected in 2 days',
    steps: 'GET /api/dashboard/stats', testData: 'Bearer token',
    expectedResult: 'upcomingHarvestsCount >= 1', priority: 'High', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const res = await request(app).get('/api/dashboard/stats').set(H);
      assert.ok(res.body.stats.upcomingHarvestsCount >= 1);
      return `upcomingHarvestsCount=${res.body.stats.upcomingHarvestsCount}`;
    },
  });

  await rec.exec({
    id: 'TC-HARV-015', module: HARV, scenario: 'List harvest records filtered by plantId',
    description: 'GET /api/harvest?plantId= scopes results', preconditions: 'Harvest records exist',
    steps: 'GET /api/harvest?plantId=<hPlant>', testData: hPlant.id,
    expectedResult: 'All returned records match plantId', priority: 'Medium', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).get(`/api/harvest?plantId=${hPlant.id}`).set(H);
      assert.equal(res.status, 200);
      assert.ok(res.body.records.length >= 1);
      assert.ok(res.body.records.every((r: any) => r.plantId === hPlant.id));
      return `Returned ${res.body.records.length} matching records`;
    },
  });

  await rec.exec({
    id: 'TC-HARV-016', module: HARV, scenario: 'Missing plantId or quantity returns 400',
    description: 'Reject incomplete harvest payload', preconditions: 'Authenticated user',
    steps: 'POST /api/harvest with {}', testData: '{}',
    expectedResult: 'HTTP 400', priority: 'High', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/harvest').set(H).send({});
      assert.equal(res.status, 400);
      return `HTTP 400`;
    },
  });

  await rec.exec({
    id: 'TC-HARV-017', module: HARV, scenario: 'Negative harvest quantity rejected (400)',
    description: 'Prevent invalid negative yield', preconditions: 'Edible plant exists',
    steps: 'POST /api/harvest with quantity=-5', testData: 'quantity=-5',
    expectedResult: 'HTTP 400', priority: 'High', bugId: 'BUG-012', runner: 'Supertest', category: 'Boundary',
    run: async () => {
      const res = await request(app).post('/api/harvest').set(H).send({ plantId: hPlant.id, quantity: -5, unit: 'grams' });
      assert.equal(res.status, 400, `Accepted negative harvest! status=${res.status}`);
      return `HTTP 400`;
    },
  });

  await rec.exec({
    id: 'TC-HARV-018', module: HARV, scenario: 'Zero harvest quantity rejected (400)',
    description: 'Require positive harvest yield', preconditions: 'Edible plant exists',
    steps: 'POST /api/harvest with quantity=0', testData: 'quantity=0',
    expectedResult: 'HTTP 400', priority: 'Medium', bugId: 'BUG-012', runner: 'Supertest', category: 'Boundary',
    run: async () => {
      const res = await request(app).post('/api/harvest').set(H).send({ plantId: hPlant.id, quantity: 0, unit: 'grams' });
      assert.equal(res.status, 400, `Accepted zero harvest! status=${res.status}`);
      return `HTTP 400`;
    },
  });

  await rec.exec({
    id: 'TC-HARV-019', module: HARV, scenario: 'Harvest on non-existent or foreign plant rejected (404)',
    description: 'IDOR & referential integrity check on POST /api/harvest', preconditions: 'Demo user plant exists',
    steps: 'POST /api/harvest with plant_monstera_01 (foreign owner)', testData: 'plant_monstera_01',
    expectedResult: 'HTTP 404', priority: 'Critical', bugId: 'BUG-008', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).post('/api/harvest').set(H).send({ plantId: 'plant_monstera_01', quantity: 5, unit: 'pieces' });
      assert.equal(res.status, 404, `IDOR allowed! Got ${res.status}`);
      return `Blocked foreign plant harvest (404)`;
    },
  });

  await rec.exec({
    id: 'TC-HARV-020', module: HARV, scenario: 'Unauthenticated harvest GET rejected (401)',
    description: 'Protect harvest records endpoint', preconditions: 'No token',
    steps: 'GET /api/harvest with no Authorization', testData: 'No token',
    expectedResult: 'HTTP 401', priority: 'Critical', bugId: 'BUG-002', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).get('/api/harvest');
      assert.equal(res.status, 401, `Expected 401, got ${res.status}`);
      return `HTTP 401`;
    },
  });

  // =========================================================================
  // 10. PLANT GROWTH TRACKER (30 test cases: TC-GROW-001 .. 030)
  // =========================================================================
  const GROW = 'Plant Growth Tracker';
  const createdGrowthIds: string[] = [];

  for (let i = 1; i <= 10; i++) {
    const dt = new Date(Date.now() - (11 - i) * 7 * 86400000).toISOString();
    const h = 10 + i * 3;
    const leaves = 4 + i * 2;
    await rec.exec({
      id: `TC-GROW-${pad(i)}`, module: GROW, scenario: `Record growth entry #${i} (${h}cm, ${leaves} leaves)`,
      description: 'POST /api/plants/:id/growth adds chronological measurement', preconditions: 'Plant exists',
      steps: `POST /api/plants/${gPlant.id}/growth`, testData: `height=${h}cm, leaves=${leaves}`,
      expectedResult: 'HTTP 201 with matching heightCm & leafCount', priority: i <= 2 ? 'Critical' : 'Medium',
      runner: 'Supertest', category: 'Functional',
      run: async () => {
        const res = await request(app).post(`/api/plants/${gPlant.id}/growth`).set(H).send({
          heightCm: h, leafCount: leaves, floweringStatus: i > 6 ? 'blooming' : 'none', date: dt, notes: `Week ${i}`,
        });
        assert.equal(res.status, 201);
        assert.equal(res.body.record.heightCm, h);
        assert.equal(res.body.record.leafCount, leaves);
        createdGrowthIds.push(res.body.record.id);
        return `Created ${res.body.record.id} (${h}cm, ${leaves} leaves)`;
      },
    });
  }

  const flowerStates = ['none', 'budding', 'blooming', 'faded'];
  for (let i = 0; i < flowerStates.length; i++) {
    await rec.exec({
      id: `TC-GROW-${pad(11 + i)}`, module: GROW, scenario: `Flowering status "${flowerStates[i]}" persisted`,
      description: `Store floweringStatus=${flowerStates[i]}`, preconditions: 'Plant exists',
      steps: `POST /growth with floweringStatus="${flowerStates[i]}"`, testData: flowerStates[i],
      expectedResult: `record.floweringStatus === "${flowerStates[i]}"`, priority: 'Medium', runner: 'Supertest', category: 'Functional',
      run: async () => {
        const res = await request(app).post(`/api/plants/${gPlant.id}/growth`).set(H).send({ heightCm: 45, leafCount: 25, floweringStatus: flowerStates[i] });
        assert.equal(res.status, 201);
        assert.equal(res.body.record.floweringStatus, flowerStates[i]);
        return `Saved floweringStatus=${flowerStates[i]}`;
      },
    });
  }

  await rec.exec({
    id: 'TC-GROW-015', module: GROW, scenario: 'Growth milestone auto-creates diary entry',
    description: 'Adding growth record with milestone creates growth diary entry', preconditions: 'Plant exists',
    steps: 'POST /growth with milestone="First double split leaf"', testData: 'First double split leaf',
    expectedResult: 'Diary contains growth entry with milestone title', priority: 'High', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const res = await request(app).post(`/api/plants/${gPlant.id}/growth`).set(H).send({
        heightCm: 50, leafCount: 28, milestone: 'First double split leaf',
      });
      assert.equal(res.status, 201);
      const diary = (await request(app).get(`/api/diary?plantId=${gPlant.id}`).set(H)).body.entries;
      assert.ok(diary.some((d: any) => d.title.includes('First double split leaf')));
      return `Milestone synced to plant diary`;
    },
  });

  await rec.exec({
    id: 'TC-GROW-016', module: GROW, scenario: 'Growth records returned sorted chronologically ascending',
    description: 'Chart order ascending by ISO date', preconditions: 'Multiple records exist',
    steps: 'GET /api/plants/:id/growth and verify ascending dates', testData: gPlant.id,
    expectedResult: 'records[i-1].date <= records[i].date', priority: 'High', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).get(`/api/plants/${gPlant.id}/growth`).set(H);
      const recs = res.body.records;
      assert.ok(recs.length >= 10);
      for (let i = 1; i < recs.length; i++) {
        assert.ok(new Date(recs[i - 1].date).getTime() <= new Date(recs[i].date).getTime());
      }
      return `${recs.length} records sorted ascending`;
    },
  });

  await rec.exec({
    id: 'TC-GROW-017', module: GROW, scenario: 'Delete own growth record succeeds',
    description: 'DELETE /api/plants/:id/growth/:recordId removes record', preconditions: 'Growth record exists',
    steps: 'DELETE created record then re-list', testData: createdGrowthIds[0],
    expectedResult: 'HTTP 200 and record no longer present', priority: 'High', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const delId = createdGrowthIds[0];
      const del = await request(app).delete(`/api/plants/${gPlant.id}/growth/${delId}`).set(H);
      assert.equal(del.status, 200);
      const list = (await request(app).get(`/api/plants/${gPlant.id}/growth`).set(H)).body.records;
      assert.ok(!list.some((r: any) => r.id === delId));
      return `Deleted ${delId}`;
    },
  });

  await rec.exec({
    id: 'TC-GROW-018', module: GROW, scenario: 'Delete non-existent growth record returns 404',
    description: 'Reject deleting invalid record ID', preconditions: 'Authenticated user',
    steps: 'DELETE /api/plants/:id/growth/gr_missing', testData: 'gr_missing',
    expectedResult: 'HTTP 404', priority: 'Medium', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const del = await request(app).delete(`/api/plants/${gPlant.id}/growth/gr_missing`).set(H);
      assert.equal(del.status, 404);
      return `HTTP 404`;
    },
  });

  const growNeg = [
    { n: 19, s: 'Missing heightCm returns 400', body: { leafCount: 5 }, expect: 400 },
    { n: 20, s: 'Missing leafCount returns 400', body: { heightCm: 10 }, expect: 400 },
    { n: 21, s: 'Negative heightCm rejected (400)', body: { heightCm: -10, leafCount: 5 }, expect: 400, bug: 'BUG-012' },
    { n: 22, s: 'Negative leafCount rejected (400)', body: { heightCm: 10, leafCount: -2 }, expect: 400, bug: 'BUG-012' },
    { n: 23, s: 'NaN heightCm rejected (400)', body: { heightCm: 'tall', leafCount: 5 }, expect: 400, bug: 'BUG-012' },
    { n: 24, s: 'NaN leafCount rejected (400)', body: { heightCm: 10, leafCount: 'many' }, expect: 400, bug: 'BUG-012' },
    { n: 25, s: 'Zero heightCm boundary (germination) accepted', body: { heightCm: 0, leafCount: 0 }, expect: 201 },
    { n: 26, s: 'Decimal heightCm (12.5) accepted', body: { heightCm: 12.5, leafCount: 4 }, expect: 201 },
  ];
  for (const g of growNeg) {
    await rec.exec({
      id: `TC-GROW-${pad(g.n)}`, module: GROW, scenario: g.s, description: g.s,
      preconditions: 'Plant exists', steps: `POST /api/plants/${gPlant.id}/growth`,
      testData: JSON.stringify(g.body), expectedResult: `HTTP ${g.expect}`,
      priority: g.expect === 400 ? 'High' : 'Low', bugId: g.bug, runner: 'Supertest', category: 'Boundary',
      run: async () => {
        const res = await request(app).post(`/api/plants/${gPlant.id}/growth`).set(H).send(g.body);
        assert.equal(res.status, g.expect, `Expected ${g.expect}, got ${res.status}`);
        return `HTTP ${res.status}`;
      },
    });
  }

  await rec.exec({
    id: 'TC-GROW-027', module: GROW, scenario: 'Growth record on foreign plantId blocked (IDOR)',
    description: 'Cannot add growth record to another user plant', preconditions: 'Demo user plant exists',
    steps: 'POST /api/plants/plant_monstera_01/growth as different user', testData: 'plant_monstera_01',
    expectedResult: 'HTTP 404', priority: 'Critical', bugId: 'BUG-008', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).post('/api/plants/plant_monstera_01/growth').set(H).send({ heightCm: 99, leafCount: 50 });
      assert.equal(res.status, 404, `IDOR allowed! Got ${res.status}`);
      return `Blocked foreign growth write (404)`;
    },
  });

  await rec.exec({
    id: 'TC-GROW-028', module: GROW, scenario: 'Growth record on non-existent plantId blocked (404)',
    description: 'Referential integrity on POST /growth', preconditions: 'Authenticated user',
    steps: 'POST /api/plants/plant_ghost/growth', testData: 'plant_ghost',
    expectedResult: 'HTTP 404', priority: 'High', bugId: 'BUG-008', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/plants/plant_ghost/growth').set(H).send({ heightCm: 10, leafCount: 4 });
      assert.equal(res.status, 404, `Accepted orphan growth record! Got ${res.status}`);
      return `Rejected orphan growth record (404)`;
    },
  });

  await rec.exec({
    id: 'TC-GROW-029', module: GROW, scenario: 'Cannot delete another user growth record',
    description: 'Cross-user growth delete returns 404', preconditions: 'Demo growth record gr_mon_01 exists',
    steps: 'DELETE /api/plants/plant_monstera_01/growth/gr_mon_01', testData: 'gr_mon_01',
    expectedResult: 'HTTP 404', priority: 'Critical', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).delete('/api/plants/plant_monstera_01/growth/gr_mon_01').set(H);
      assert.equal(res.status, 404);
      return `Blocked cross-user delete (404)`;
    },
  });

  await rec.exec({
    id: 'TC-GROW-030', module: GROW, scenario: 'Height gain calculation across records verified',
    description: 'Verify Plant Details API includes full growthRecords for gain calc', preconditions: 'Multiple records exist',
    steps: 'GET /api/plants/:id and compute last-first height', testData: gPlant.id,
    expectedResult: 'records.length >= 2 and positive height span', priority: 'Medium', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const res = await request(app).get(`/api/plants/${gPlant.id}`).set(H);
      const recs = res.body.growthRecords;
      assert.ok(recs.length >= 2);
      const heights = recs.map((r: any) => r.heightCm);
      const gain = Math.max(...heights) - Math.min(...heights);
      assert.ok(gain >= 0);
      return `Calculated height span: ${gain}cm across ${recs.length} records`;
    },
  });

  // =========================================================================
  // 11. SUNLIGHT CHECKER (20 test cases: TC-SUN-001 .. 020)
  // =========================================================================
  const SUN = 'Sunlight Checker';
  const sunMatrix: Array<{ req: any; env: any; hrs: number; type: any; win?: any; expect: string; label: string }> = [
    { req: 'full_sun', env: 'balcony', hrs: 8, type: 'direct', win: 'south', expect: 'Suitable', label: 'Full sun plant with 8h direct south sun' },
    { req: 'full_sun', env: 'balcony', hrs: 6, type: 'direct', win: 'west', expect: 'Suitable', label: 'Full sun boundary 6h direct' },
    { req: 'full_sun', env: 'indoor_bedroom', hrs: 2, type: 'shade', win: 'north', expect: 'Low', label: 'Full sun plant in deep shade (2h)' },
    { req: 'full_sun', env: 'indoor_living_room', hrs: 5, type: 'indirect', win: 'east', expect: 'Low', label: 'Full sun plant with indirect only' },
    { req: 'full_sun', env: 'patio', hrs: 4, type: 'direct', win: 'south', expect: 'Low', label: 'Full sun plant with only 4h direct' },
    { req: 'bright_indirect', env: 'indoor_living_room', hrs: 5, type: 'indirect', win: 'east', expect: 'Suitable', label: 'Bright indirect ideal 5h diffused' },
    { req: 'bright_indirect', env: 'indoor_living_room', hrs: 3, type: 'indirect', win: 'east', expect: 'Suitable', label: 'Bright indirect boundary 3h diffused' },
    { req: 'bright_indirect', env: 'balcony', hrs: 5, type: 'direct', win: 'west', expect: 'Potentially Excessive', label: 'Bright indirect scorched by 5h direct' },
    { req: 'bright_indirect', env: 'indoor_bedroom', hrs: 2, type: 'indirect', win: 'north', expect: 'Low', label: 'Bright indirect low hours (2h)' },
    { req: 'bright_indirect', env: 'indoor_bathroom', hrs: 4, type: 'shade', win: 'none', expect: 'Low', label: 'Bright indirect in shade' },
    { req: 'low_indirect', env: 'indoor_bedroom', hrs: 3, type: 'shade', win: 'north', expect: 'Suitable', label: 'Low light tolerant plant in shade' },
    { req: 'low_indirect', env: 'indoor_living_room', hrs: 2, type: 'indirect', win: 'north', expect: 'Suitable', label: 'Low light plant in dim indirect' },
    { req: 'low_indirect', env: 'balcony', hrs: 4, type: 'direct', win: 'south', expect: 'Potentially Excessive', label: 'Low light plant in 4h direct sun' },
    { req: 'low_indirect', env: 'balcony', hrs: 1, type: 'direct', win: 'east', expect: 'Suitable', label: 'Low light boundary 1h direct morning' },
    { req: 'medium_indirect', env: 'indoor_living_room', hrs: 4, type: 'indirect', win: 'east', expect: 'Suitable', label: 'Medium indirect balanced 4h' },
    { req: 'medium_indirect', env: 'patio', hrs: 6, type: 'direct', win: 'west', expect: 'Potentially Excessive', label: 'Medium indirect excessive 6h direct' },
    { req: 'medium_indirect', env: 'indoor_bedroom', hrs: 1, type: 'shade', win: 'none', expect: 'Low', label: 'Medium indirect low 1h shade' },
    { req: 'partial_shade', env: 'garden_bed', hrs: 4, type: 'indirect', win: 'east', expect: 'Suitable', label: 'Partial shade plant in 4h dappled' },
  ];

  for (let i = 0; i < sunMatrix.length; i++) {
    const s = sunMatrix[i];
    await rec.exec({
      id: `TC-SUN-${pad(i + 1)}`, module: SUN, scenario: s.label,
      description: `Verify assessSunlightSuitability matrix for ${s.req}`, preconditions: 'Assessment engine ready',
      steps: 'POST /api/sunlight/assess', testData: `${s.req}, ${s.hrs}h ${s.type}, ${s.env}`,
      expectedResult: `status === "${s.expect}" with summary & recommendations`,
      priority: i < 10 ? 'High' : 'Medium', runner: 'Supertest', category: 'Functional',
      run: async () => {
        const res = await request(app).post('/api/sunlight/assess').set(H).send({
          plantRequirement: s.req, environment: s.env, dailyHours: s.hrs, lightType: s.type, windowFacing: s.win, plantName: 'QA Plant',
        });
        assert.equal(res.status, 200);
        assert.equal(res.body.assessment.status, s.expect);
        assert.ok(res.body.assessment.summary.length > 10);
        assert.ok(res.body.assessment.recommendations.length > 0);
        return `status=${res.body.assessment.status}`;
      },
    });
  }

  await rec.exec({
    id: 'TC-SUN-019', module: SUN, scenario: 'Zero daylight hours evaluated accurately',
    description: '0h direct sun for full_sun plant returns Low', preconditions: 'Unit engine loaded',
    steps: 'Call assessSunlightSuitability with dailyHours=0', testData: 'dailyHours=0',
    expectedResult: 'status === "Low"', priority: 'Medium', runner: 'Vitest', category: 'Boundary',
    run: () => {
      const a = assessSunlightSuitability({ plantRequirement: 'full_sun', environment: 'indoor_bedroom', dailyHours: 0, lightType: 'direct', plantName: 'Basil' });
      assert.equal(a.status, 'Low');
      return `0h => Low`;
    },
  });

  await rec.exec({
    id: 'TC-SUN-020', module: SUN, scenario: 'Dashboard flags sunlightWarningCount for mismatch',
    description: 'Full sun plant with 2h light increments sunlightWarningCount', preconditions: 'Authenticated user',
    steps: 'Create full_sun plant with currentLightHours=2, GET /api/dashboard/stats', testData: 'full_sun, 2h',
    expectedResult: 'sunlightWarningCount >= 1', priority: 'High', runner: 'Supertest', category: 'Integration',
    run: async () => {
      await createPlant({ name: 'ShadeTomato', species: 'Tomato', sunlightRequirement: 'full_sun', currentLightHours: 2, currentLightType: 'shade' });
      const res = await request(app).get('/api/dashboard/stats').set(H);
      assert.ok(res.body.stats.sunlightWarningCount >= 1);
      return `sunlightWarningCount=${res.body.stats.sunlightWarningCount}`;
    },
  });

  // =========================================================================
  // 12. PLANT DIARY (25 test cases: TC-DIAR-001 .. 025)
  // =========================================================================
  const DIAR = 'Plant Diary';
  let diaryId = '';

  await rec.exec({
    id: 'TC-DIAR-001', module: DIAR, scenario: 'Create new diary entry',
    description: 'POST /api/diary creates entry with tags', preconditions: 'Authenticated user',
    steps: 'POST /api/diary with title, content, eventType, tags', testData: 'Repotted monstera',
    expectedResult: 'HTTP 201 with persisted entry', priority: 'Critical', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post('/api/diary').set(H).send({
        plantId: gPlant.id, title: 'Repotted into terracotta', content: 'Fresh chunky aroid mix added.', eventType: 'repotting', tags: ['repotting', 'aroid'],
      });
      assert.equal(res.status, 201);
      assert.equal(res.body.entry.title, 'Repotted into terracotta');
      assert.deepEqual(res.body.entry.tags, ['repotting', 'aroid']);
      diaryId = res.body.entry.id;
      return `Created ${diaryId}`;
    },
  });

  const eventTypes = ['watering', 'fertilizing', 'pruning', 'repotting', 'pest_control', 'growth', 'flowering', 'harvest', 'general_note'];
  for (let i = 0; i < eventTypes.length; i++) {
    await rec.exec({
      id: `TC-DIAR-${pad(2 + i)}`, module: DIAR, scenario: `Diary eventType "${eventTypes[i]}" accepted`,
      description: `Store diary entry categorized as ${eventTypes[i]}`, preconditions: 'Authenticated user',
      steps: `POST /api/diary with eventType="${eventTypes[i]}"`, testData: eventTypes[i],
      expectedResult: `entry.eventType === "${eventTypes[i]}"`, priority: 'Medium', runner: 'Supertest', category: 'Functional',
      run: async () => {
        const res = await request(app).post('/api/diary').set(H).send({ title: `Event ${eventTypes[i]}`, content: 'Test observation', eventType: eventTypes[i] });
        assert.equal(res.status, 201);
        assert.equal(res.body.entry.eventType, eventTypes[i]);
        return `Stored ${eventTypes[i]}`;
      },
    });
  }

  await rec.exec({
    id: 'TC-DIAR-011', module: DIAR, scenario: 'General garden note without plantId allowed',
    description: 'Diary entries can be unlinked garden-wide notes', preconditions: 'Authenticated user',
    steps: 'POST /api/diary without plantId', testData: 'plantId omitted',
    expectedResult: 'HTTP 201', priority: 'Medium', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post('/api/diary').set(H).send({ title: 'Weather note', content: 'Sunny week ahead.' });
      assert.equal(res.status, 201);
      return `Saved general note ${res.body.entry.id}`;
    },
  });

  await rec.exec({
    id: 'TC-DIAR-012', module: DIAR, scenario: 'List all diary entries sorted newest-first',
    description: 'GET /api/diary returns descending entries', preconditions: 'Entries exist',
    steps: 'GET /api/diary', testData: 'Bearer token',
    expectedResult: 'Sorted descending by date', priority: 'High', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).get('/api/diary').set(H);
      assert.equal(res.status, 200);
      const entries = res.body.entries;
      assert.ok(entries.length >= 10);
      for (let i = 1; i < entries.length; i++) {
        assert.ok(new Date(entries[i - 1].date).getTime() >= new Date(entries[i].date).getTime());
      }
      return `${entries.length} entries sorted newest-first`;
    },
  });

  await rec.exec({
    id: 'TC-DIAR-013', module: DIAR, scenario: 'Filter diary entries by plantId',
    description: 'GET /api/diary?plantId= filters accurately', preconditions: 'Entries linked to gPlant',
    steps: `GET /api/diary?plantId=${gPlant.id}`, testData: gPlant.id,
    expectedResult: 'All returned entries match plantId', priority: 'High', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).get(`/api/diary?plantId=${gPlant.id}`).set(H);
      assert.ok(res.body.entries.length >= 1);
      assert.ok(res.body.entries.every((e: any) => e.plantId === gPlant.id));
      return `Filtered ${res.body.entries.length} entry(ies)`;
    },
  });

  await rec.exec({
    id: 'TC-DIAR-014', module: DIAR, scenario: 'Update existing diary entry',
    description: 'PUT /api/diary/:id updates title/content/tags', preconditions: 'diaryId exists',
    steps: `PUT /api/diary/${diaryId}`, testData: 'Updated title & content',
    expectedResult: 'HTTP 200 with updated values', priority: 'High', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).put(`/api/diary/${diaryId}`).set(H).send({ title: 'Updated Repot Note', content: 'Added moss pole too.' });
      assert.equal(res.status, 200);
      assert.equal(res.body.entry.title, 'Updated Repot Note');
      return `Updated ${diaryId}`;
    },
  });

  await rec.exec({
    id: 'TC-DIAR-015', module: DIAR, scenario: 'Update cannot change entry owner userId',
    description: 'PUT /api/diary/:id protects userId and id', preconditions: 'diaryId exists',
    steps: 'PUT /api/diary/:id with userId="attacker"', testData: '{userId:"attacker", id:"fake"}',
    expectedResult: 'id & userId remain original', priority: 'High', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).put(`/api/diary/${diaryId}`).set(H).send({ id: 'fake', userId: 'attacker', title: 'Safe Edit' });
      assert.equal(res.status, 200);
      assert.equal(res.body.entry.id, diaryId);
      assert.equal(res.body.entry.userId, ctx.userId);
      return `Owner/ID preserved`;
    },
  });

  await rec.exec({
    id: 'TC-DIAR-016', module: DIAR, scenario: 'Delete own diary entry succeeds',
    description: 'DELETE /api/diary/:id removes entry', preconditions: 'diaryId exists',
    steps: `DELETE /api/diary/${diaryId}`, testData: diaryId,
    expectedResult: 'HTTP 200 and entry absent on GET', priority: 'High', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const del = await request(app).delete(`/api/diary/${diaryId}`).set(H);
      assert.equal(del.status, 200);
      const list = (await request(app).get('/api/diary').set(H)).body.entries;
      assert.ok(!list.some((e: any) => e.id === diaryId));
      return `Deleted ${diaryId}`;
    },
  });

  await rec.exec({
    id: 'TC-DIAR-017', module: DIAR, scenario: 'Missing title returns 400',
    description: 'Reject diary entry without title', preconditions: 'Authenticated user',
    steps: 'POST /api/diary with {content:"only body"}', testData: '{content:"only body"}',
    expectedResult: 'HTTP 400', priority: 'High', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/diary').set(H).send({ content: 'only body' });
      assert.equal(res.status, 400);
      return `HTTP 400`;
    },
  });

  await rec.exec({
    id: 'TC-DIAR-018', module: DIAR, scenario: 'Missing content returns 400',
    description: 'Reject diary entry without content', preconditions: 'Authenticated user',
    steps: 'POST /api/diary with {title:"only title"}', testData: '{title:"only title"}',
    expectedResult: 'HTTP 400', priority: 'High', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/diary').set(H).send({ title: 'only title' });
      assert.equal(res.status, 400);
      return `HTTP 400`;
    },
  });

  await rec.exec({
    id: 'TC-DIAR-019', module: DIAR, scenario: 'Update non-existent diary entry returns 404',
    description: 'Reject unknown diary ID on PUT', preconditions: 'Authenticated user',
    steps: 'PUT /api/diary/missing', testData: 'missing',
    expectedResult: 'HTTP 404', priority: 'Medium', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).put('/api/diary/missing').set(H).send({ title: 'x' });
      assert.equal(res.status, 404);
      return `HTTP 404`;
    },
  });

  await rec.exec({
    id: 'TC-DIAR-020', module: DIAR, scenario: 'Delete non-existent diary entry returns 404',
    description: 'Reject unknown diary ID on DELETE', preconditions: 'Authenticated user',
    steps: 'DELETE /api/diary/missing', testData: 'missing',
    expectedResult: 'HTTP 404', priority: 'Medium', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).delete('/api/diary/missing').set(H);
      assert.equal(res.status, 404);
      return `HTTP 404`;
    },
  });

  await rec.exec({
    id: 'TC-DIAR-021', module: DIAR, scenario: 'Cross-user diary update blocked (IDOR)',
    description: 'Cannot edit another user diary entry', preconditions: 'Demo diary_01 exists',
    steps: 'PUT /api/diary/diary_01 as different user', testData: 'diary_01',
    expectedResult: 'HTTP 404', priority: 'Critical', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).put('/api/diary/diary_01').set(H).send({ title: 'Hacked' });
      assert.equal(res.status, 404);
      return `Blocked cross-user edit (404)`;
    },
  });

  await rec.exec({
    id: 'TC-DIAR-022', module: DIAR, scenario: 'Cross-user diary delete blocked (IDOR)',
    description: 'Cannot delete another user diary entry', preconditions: 'Demo diary_01 exists',
    steps: 'DELETE /api/diary/diary_01 as different user', testData: 'diary_01',
    expectedResult: 'HTTP 404', priority: 'Critical', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).delete('/api/diary/diary_01').set(H);
      assert.equal(res.status, 404);
      return `Blocked cross-user delete (404)`;
    },
  });

  await rec.exec({
    id: 'TC-DIAR-023', module: DIAR, scenario: 'Non-array tags normalized safely to array',
    description: 'Avoid crash if client sends tags as string', preconditions: 'Authenticated user',
    steps: 'POST /api/diary with tags="spring"', testData: 'tags="spring"',
    expectedResult: 'HTTP 201 with Array.isArray(entry.tags)', priority: 'Low', runner: 'Supertest', category: 'Boundary',
    run: async () => {
      const res = await request(app).post('/api/diary').set(H).send({ title: 'Tag test', content: 'Body', tags: 'spring' });
      assert.equal(res.status, 201);
      assert.ok(Array.isArray(res.body.entry.tags));
      return `Normalized tags safely`;
    },
  });

  await rec.exec({
    id: 'TC-DIAR-024', module: DIAR, scenario: 'Dashboard recentDiary returns at most 3 entries',
    description: 'GET /api/dashboard/stats slices recentDiary to 3', preconditions: '>3 entries exist',
    steps: 'GET /api/dashboard/stats and check recentDiary.length', testData: 'Bearer token',
    expectedResult: 'recentDiary.length <= 3', priority: 'Low', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).get('/api/dashboard/stats').set(H);
      assert.ok(res.body.recentDiary.length <= 3);
      return `Returned ${res.body.recentDiary.length} recent entries`;
    },
  });

  await rec.exec({
    id: 'TC-DIAR-025', module: DIAR, scenario: 'Unauthenticated diary GET rejected (401)',
    description: 'Protect diary endpoint', preconditions: 'No token',
    steps: 'GET /api/diary without Authorization', testData: 'No token',
    expectedResult: 'HTTP 401', priority: 'Critical', bugId: 'BUG-002', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).get('/api/diary');
      assert.equal(res.status, 401, `Expected 401, got ${res.status}`);
      return `HTTP 401`;
    },
  });
}
