import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import request from 'supertest';
import type { Express } from 'express';
import { SuiteRecorder } from './runner.ts';
import { suggestPlantImage, getFallbackPlantImage, BOTANICAL_PRESETS } from '../../src/utils/plantImages.ts';
import { store } from '../../server/store.ts';

const IMG_DIR = path.resolve(process.cwd(), 'test', 'fixtures', 'images');
const pad = (n: number) => String(n).padStart(3, '0');

function loadImg(filename: string, mime: string): string {
  const buf = fs.readFileSync(path.join(IMG_DIR, filename));
  return `data:${mime};base64,${buf.toString('base64')}`;
}

export async function runAiScanningSuite(rec: SuiteRecorder, app: Express, ctx: { token: string; plantId: string }) {
  const H = { Authorization: `Bearer ${ctx.token}` };
  const hasGemini = Boolean(process.env.GEMINI_API_KEY);
  const aiNote = hasGemini
    ? 'Executed with live Gemini 3.8 Flash API.'
    : 'GEMINI_API_KEY not configured in .env; executed against server-side binary decoder & spectral/botanical vision validator (offline mode).';

  // =========================================================================
  // 4. AI PLANT IMAGE SCANNING (60 test cases: TC-SCAN-001 .. 060)
  // =========================================================================
  const SCAN = 'AI Plant Image Scanning';

  // Healthy & Valid Plant Images (001-012)
  const validPlants: Array<[string, string, string, string]> = [
    ['healthy_monstera.jpg', 'image/jpeg', 'Monstera Deliciosa', 'Healthy Monstera leaf JPEG'],
    ['healthy_basil.png', 'image/png', 'Ocimum basilicum', 'Healthy Basil leaf PNG'],
    ['healthy_succulent.webp', 'image/webp', 'Echeveria', 'Healthy Succulent WEBP'],
    ['healthy_fern.jpg', 'image/jpeg', 'Nephrolepis exaltata', 'Healthy Fern frond JPEG'],
    ['healthy_leaf_stem.png', 'image/png', 'Ficus elastica', 'Healthy leaf and stem PNG'],
    ['diseased_chlorosis_yellow.jpg', 'image/jpeg', 'Solanum lycopersicum', 'Yellow chlorotic leaf JPEG'],
    ['diseased_leaf_spots.jpg', 'image/jpeg', 'Rosa chinensis', 'Spotted diseased leaf JPEG'],
    ['diseased_powdery_mildew.png', 'image/png', 'Cucurbita pepo', 'Powdery mildew leaf PNG'],
    ['diseased_brown_tips.jpg', 'image/jpeg', 'Calathea', 'Brown crispy tips leaf JPEG'],
    ['plant_flower.jpg', 'image/jpeg', 'Hibiscus', 'Flowering plant with green foliage JPEG'],
    ['plant_fruit_tomato.jpg', 'image/jpeg', 'Solanum lycopersicum', 'Tomato fruit cluster on vine JPEG'],
    ['multiple_plants.jpg', 'image/jpeg', 'Mixed Houseplants', 'Multiple potted plants JPEG'],
  ];

  for (let i = 0; i < validPlants.length; i++) {
    const [file, mime, species, label] = validPlants[i];
    await rec.exec({
      id: `TC-SCAN-${pad(i + 1)}`, module: SCAN,
      scenario: `Accept valid plant image: ${label}`,
      description: `POST /api/disease/analyze accepts ${file} (${mime}) and produces structured report`,
      preconditions: 'Authenticated user; binary image fixture generated',
      steps: `Encode ${file} as data URI, POST to /api/disease/analyze`,
      testData: `${file} (${mime})`,
      expectedResult: 'HTTP 200 with structured PlantHealthReport and no rejection error',
      priority: i < 5 ? 'Critical' : 'High', bugId: i >= 5 ? undefined : undefined,
      remarks: aiNote, runner: 'Supertest', category: 'Functional',
      run: async () => {
        const res = await request(app).post('/api/disease/analyze').set(H).send({
          plantSpecies: species,
          symptoms: i >= 5 && i <= 8 ? ['Yellowing leaves', 'Leaf spots'] : [],
          imageBase64: loadImg(file, mime),
          imageMimeType: mime,
        });
        assert.equal(res.status, 200, `Expected 200 for valid plant ${file}, got ${res.status}: ${res.body.error}`);
        assert.ok(res.body.report?.diagnosisTitle);
        assert.ok(res.body.report?.expertDisclaimer);
        return `Accepted (${res.status}): "${res.body.report.diagnosisTitle}"`;
      },
    });
  }

  // Raw base64 without data URI prefix & different species (013-016)
  await rec.exec({
    id: 'TC-SCAN-013', module: SCAN, scenario: 'Accept raw JPEG base64 without data URL prefix',
    description: 'Support raw base64 payload with explicit imageMimeType',
    preconditions: 'Authenticated user', steps: 'POST /api/disease/analyze with raw base64 bytes',
    testData: 'healthy_monstera.jpg (no prefix)', expectedResult: 'HTTP 200 with valid report',
    priority: 'High', remarks: aiNote, runner: 'Supertest', category: 'Functional',
    run: async () => {
      const raw = fs.readFileSync(path.join(IMG_DIR, 'healthy_monstera.jpg')).toString('base64');
      const res = await request(app).post('/api/disease/analyze').set(H).send({ plantSpecies: 'Monstera', imageBase64: raw, imageMimeType: 'image/jpeg' });
      assert.equal(res.status, 200, `Got ${res.status}: ${res.body.error}`);
      return `Accepted raw base64 JPEG`;
    },
  });

  await rec.exec({
    id: 'TC-SCAN-014', module: SCAN, scenario: 'Accept raw PNG base64 without data URL prefix',
    description: 'Support raw PNG base64 payload', preconditions: 'Authenticated user',
    steps: 'POST /api/disease/analyze with raw PNG base64', testData: 'healthy_basil.png (no prefix)',
    expectedResult: 'HTTP 200', priority: 'Medium', remarks: aiNote, runner: 'Supertest', category: 'Functional',
    run: async () => {
      const raw = fs.readFileSync(path.join(IMG_DIR, 'healthy_basil.png')).toString('base64');
      const res = await request(app).post('/api/disease/analyze').set(H).send({ plantSpecies: 'Basil', imageBase64: raw, imageMimeType: 'image/png' });
      assert.equal(res.status, 200, `Got ${res.status}: ${res.body.error}`);
      return `Accepted raw base64 PNG`;
    },
  });

  await rec.exec({
    id: 'TC-SCAN-015', module: SCAN, scenario: 'Chat endpoint accepts valid plant image attachment',
    description: 'POST /api/chat accepts valid plant image', preconditions: 'Authenticated user',
    steps: 'POST /api/chat with healthy_monstera.jpg', testData: 'healthy_monstera.jpg',
    expectedResult: 'HTTP 200 with assistant reply', priority: 'High', remarks: aiNote, runner: 'Supertest', category: 'Integration',
    run: async () => {
      const res = await request(app).post('/api/chat').set(H).send({
        message: 'How does this Monstera leaf look?', imageBase64: loadImg('healthy_monstera.jpg', 'image/jpeg'), imageMimeType: 'image/jpeg',
      });
      assert.equal(res.status, 200, `Got ${res.status}: ${res.body.error}`);
      assert.ok(res.body.reply?.content);
      return `Chat accepted plant image`;
    },
  });

  await rec.exec({
    id: 'TC-SCAN-016', module: SCAN, scenario: 'No fake certainty percentage in AI report',
    description: 'Ensure PlantHealthReport never fabricates numeric confidence %', preconditions: 'Authenticated user',
    steps: 'POST /api/disease/analyze with healthy_leaf_stem.png', testData: 'healthy_leaf_stem.png',
    expectedResult: 'Report contains no fabricated confidenceScore or "100% certain"', priority: 'High', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post('/api/disease/analyze').set(H).send({ plantSpecies: 'Ficus', imageBase64: loadImg('healthy_leaf_stem.png', 'image/png'), imageMimeType: 'image/png' });
      assert.equal(res.status, 200);
      assert.equal(res.body.report.confidenceScore, undefined);
      assert.ok(!/100%\s*(certain|verified|accurate)/i.test(JSON.stringify(res.body.report)));
      return `No fake certainty numbers present`;
    },
  });

  // Low quality / blurry / dark / overexposed (017-024)
  const qualityCases: Array<[string, string, string, string]> = [
    ['low_res_plant.jpg', 'image/jpeg', 'Low-resolution 40x40 plant image', 'reject or warn low resolution'],
    ['blurry_plant.jpg', 'image/jpeg', 'Heavily blurred plant image', 'reject or mark inconclusive'],
    ['dark_plant.jpg', 'image/jpeg', 'Very dark underexposed plant image', 'reject dark image'],
    ['overexposed_plant.jpg', 'image/jpeg', 'Severely overexposed whiteout image', 'reject overexposed image'],
  ];
  for (let i = 0; i < qualityCases.length; i++) {
    const [file, mime, desc] = qualityCases[i];
    await rec.exec({
      id: `TC-SCAN-${pad(17 + i)}`, module: SCAN, scenario: `Quality gate: ${desc}`,
      description: `Upload ${file} and verify server rejects unusable image or clearly marks inconclusive`,
      preconditions: 'Authenticated user', steps: `POST /api/disease/analyze with ${file}`,
      testData: file, expectedResult: 'HTTP 400/422 with quality message OR report.isConclusive === false with explicit quality reason',
      priority: 'High', bugId: 'BUG-001', remarks: aiNote, runner: 'Supertest', category: 'Boundary',
      run: async () => {
        const res = await request(app).post('/api/disease/analyze').set(H).send({
          plantSpecies: 'Unknown', imageBase64: loadImg(file, mime), imageMimeType: mime,
        });
        if (res.status === 400 || res.status === 422) {
          assert.ok(res.body.error && res.body.error.length > 10);
          return `Rejected (${res.status}): ${res.body.error}`;
        }
        assert.equal(res.status, 200);
        assert.equal(res.body.report?.isConclusive, false, `Expected inconclusive for ${file}`);
        assert.match(res.body.report?.inconclusiveReason || '', /dark|blur|resolution|quality|exposed|dim|light|unclear/i, `Missing quality reason: ${res.body.report?.inconclusiveReason}`);
        return `Marked inconclusive with quality warning: ${res.body.report.inconclusiveReason}`;
      },
    });
  }

  // Quality tests via chat endpoint (021-024)
  for (let i = 0; i < qualityCases.length; i++) {
    const [file, mime, desc] = qualityCases[i];
    await rec.exec({
      id: `TC-SCAN-${pad(21 + i)}`, module: SCAN, scenario: `Chat quality gate: ${desc}`,
      description: `Ensure chat also handles ${file} safely`, preconditions: 'Authenticated user',
      steps: `POST /api/chat with ${file}`, testData: file,
      expectedResult: 'HTTP 400/422 rejection with clear message',
      priority: 'Medium', bugId: 'BUG-001', remarks: aiNote, runner: 'Supertest', category: 'Boundary',
      run: async () => {
        const res = await request(app).post('/api/chat').set(H).send({
          message: 'Identify this plant', imageBase64: loadImg(file, mime), imageMimeType: mime,
        });
        assert.ok([400, 422].includes(res.status), `Expected 400/422 for ${file}, got ${res.status}`);
        return `Rejected (${res.status}): ${res.body.error}`;
      },
    });
  }

  // CRITICAL: Non-Plant Image Rejection on /api/disease/analyze (025-034)
  const nonPlants: Array<[string, string, string]> = [
    ['nonplant_person.jpg', 'image/jpeg', 'Human portrait photo'],
    ['nonplant_animal.jpg', 'image/jpeg', 'Animal (dog/cat) photo'],
    ['nonplant_car.jpg', 'image/jpeg', 'Car / vehicle photo'],
    ['nonplant_building.jpg', 'image/jpeg', 'Building / architecture photo'],
    ['nonplant_food_pizza.jpg', 'image/jpeg', 'Food (pizza) photo'],
    ['nonplant_object_laptop.jpg', 'image/jpeg', 'Random object (laptop/mug) photo'],
    ['nonplant_screenshot.png', 'image/png', 'UI / browser screenshot'],
    ['nonplant_blank_white.png', 'image/png', 'Blank white image'],
    ['nonplant_solid_black.png', 'image/png', 'Solid black image'],
    ['nonplant_solid_blue.png', 'image/png', 'Solid blue image'],
  ];

  for (let i = 0; i < nonPlants.length; i++) {
    const [file, mime, label] = nonPlants[i];
    await rec.exec({
      id: `TC-SCAN-${pad(25 + i)}`, module: SCAN,
      scenario: `Reject non-plant image: ${label}`,
      description: `Critical Phase 3 gate: ${file} must be rejected with clear message and zero fake diagnosis`,
      preconditions: 'Authenticated user', steps: `POST /api/disease/analyze with ${file}`,
      testData: `${file} (${mime})`,
      expectedResult: 'HTTP 400 or 422 with clear non-plant rejection error; no report created',
      priority: 'Critical', bugId: 'BUG-001', remarks: aiNote, runner: 'Supertest', category: 'Negative',
      run: async () => {
        const res = await request(app).post('/api/disease/analyze').set(H).send({
          plantSpecies: 'Unknown', symptoms: ['Yellowing leaves'], imageBase64: loadImg(file, mime), imageMimeType: mime,
        });
        assert.ok([400, 422].includes(res.status), `Non-plant ${file} was ACCEPTED with HTTP ${res.status}! Fake report: ${res.body.report?.diagnosisTitle}`);
        assert.equal(res.body.report, undefined, 'Must not return fake plant diagnosis report');
        assert.ok(res.body.error && res.body.error.length > 10, 'Must return clear error message');
        return `Rejected (${res.status}): "${res.body.error}"`;
      },
    });
  }

  // Non-Plant Rejection on /api/chat (035-041)
  for (let i = 0; i < 7; i++) {
    const [file, mime, label] = nonPlants[i];
    await rec.exec({
      id: `TC-SCAN-${pad(35 + i)}`, module: SCAN,
      scenario: `AI Chat rejects non-plant image: ${label}`,
      description: `POST /api/chat must also reject non-plant image ${file}`,
      preconditions: 'Authenticated user', steps: `POST /api/chat with ${file}`,
      testData: file, expectedResult: 'HTTP 400/422 with clear non-plant message',
      priority: 'Critical', bugId: 'BUG-001', remarks: aiNote, runner: 'Supertest', category: 'Negative',
      run: async () => {
        const res = await request(app).post('/api/chat').set(H).send({
          message: 'What plant disease is this?', imageBase64: loadImg(file, mime), imageMimeType: mime,
        });
        assert.ok([400, 422].includes(res.status), `Chat accepted non-plant ${file} with HTTP ${res.status}`);
        assert.ok(res.body.error);
        return `Rejected (${res.status}): "${res.body.error}"`;
      },
    });
  }

  // Corrupted, Empty, Fake-extension, Unsupported formats, Oversized (042-054)
  const invalidFiles: Array<[string, string, string, string]> = [
    ['corrupt_empty.jpg', 'image/jpeg', 'Empty 0-byte file', 'BUG-001'],
    ['corrupt_truncated.jpg', 'image/jpeg', 'Corrupted truncated JPEG', 'BUG-001'],
    ['corrupt_truncated.png', 'image/png', 'Corrupted truncated PNG', 'BUG-001'],
    ['fake_ext_script.jpg', 'image/jpeg', 'Script payload disguised as .jpg', 'BUG-001'],
    ['unsupported.gif', 'image/gif', 'Unsupported GIF format', 'BUG-016'],
    ['unsupported.bmp', 'image/bmp', 'Unsupported BMP format', 'BUG-016'],
    ['unsupported.svg', 'image/svg+xml', 'Unsupported SVG format (XSS vector)', 'BUG-016'],
    ['unsupported.pdf', 'application/pdf', 'Unsupported PDF document', 'BUG-016'],
    ['unsupported.txt', 'text/plain', 'Unsupported plain text file', 'BUG-016'],
    ['oversized_image.png', 'image/png', 'Oversized image (>10 MB)', 'BUG-016'],
  ];

  for (let i = 0; i < invalidFiles.length; i++) {
    const [file, mime, label, bugId] = invalidFiles[i];
    await rec.exec({
      id: `TC-SCAN-${pad(42 + i)}`, module: SCAN,
      scenario: `Reject invalid/unsupported upload: ${label}`,
      description: `POST /api/disease/analyze must reject ${file} cleanly`,
      preconditions: 'Authenticated user', steps: `POST /api/disease/analyze with ${file}`,
      testData: `${file} (${mime})`, expectedResult: 'HTTP 400/413/415/422 with clear error message',
      priority: 'Critical', bugId, runner: 'Supertest', category: 'Security',
      run: async () => {
        const res = await request(app).post('/api/disease/analyze').set(H).send({
          plantSpecies: 'Unknown', imageBase64: loadImg(file, mime), imageMimeType: mime,
        });
        assert.ok([400, 413, 415, 422].includes(res.status), `${file} was accepted with HTTP ${res.status}!`);
        assert.equal(res.body.report, undefined);
        assert.ok(res.body.error);
        return `Rejected (${res.status}): "${res.body.error}"`;
      },
    });
  }

  // Edge base64 / URL / SVG / XSS / spoofed MIME cases (052-060)
  await rec.exec({
    id: 'TC-SCAN-052', module: SCAN, scenario: 'Reject malformed non-base64 garbage string',
    description: 'Reject invalid base64 payload', preconditions: 'Authenticated user',
    steps: 'POST /api/disease/analyze with imageBase64="!!!NOT_BASE64!!!"', testData: '!!!NOT_BASE64!!!',
    expectedResult: 'HTTP 400/422', priority: 'High', bugId: 'BUG-001', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/disease/analyze').set(H).send({ imageBase64: '!!!NOT_BASE64!!!', imageMimeType: 'image/jpeg' });
      assert.ok([400, 422].includes(res.status), `Got ${res.status}`);
      return `Rejected (${res.status}): ${res.body.error}`;
    },
  });

  await rec.exec({
    id: 'TC-SCAN-053', module: SCAN, scenario: 'Reject data:image/svg+xml payload disguised as image/png',
    description: 'Detect SVG XML content even when declared MIME claims image/png', preconditions: 'Authenticated user',
    steps: 'POST with SVG XML base64 and imageMimeType="image/png"', testData: 'SVG disguised as PNG',
    expectedResult: 'HTTP 400/415/422', priority: 'Critical', bugId: 'BUG-016', runner: 'Supertest', category: 'Security',
    run: async () => {
      const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>').toString('base64');
      const res = await request(app).post('/api/disease/analyze').set(H).send({ imageBase64: svg, imageMimeType: 'image/png' });
      assert.ok([400, 415, 422].includes(res.status), `SVG spoof accepted with HTTP ${res.status}`);
      return `Rejected spoofed SVG (${res.status})`;
    },
  });

  await rec.exec({
    id: 'TC-SCAN-054', module: SCAN, scenario: 'Reject PNG bytes falsely declared as image/jpeg',
    description: 'Magic byte verification rejects mismatched MIME declarations', preconditions: 'Authenticated user',
    steps: 'POST PNG buffer with imageMimeType="image/jpeg"', testData: 'PNG with wrong MIME',
    expectedResult: 'HTTP 400/415/422 OR safely sniffed and verified', priority: 'Medium', runner: 'Supertest', category: 'Security',
    run: async () => {
      const raw = fs.readFileSync(path.join(IMG_DIR, 'healthy_basil.png')).toString('base64');
      const res = await request(app).post('/api/disease/analyze').set(H).send({ imageBase64: raw, imageMimeType: 'image/jpeg' });
      assert.ok([200, 400, 415, 422].includes(res.status));
      if (res.status === 200) assert.ok(res.body.report);
      return `Handled MIME mismatch cleanly (HTTP ${res.status})`;
    },
  });

  await rec.exec({
    id: 'TC-SCAN-055', module: SCAN, scenario: 'Reject data:text/html URI payload',
    description: 'Block HTML data URI sent as imageBase64', preconditions: 'Authenticated user',
    steps: 'POST with data:text/html;base64,...', testData: 'data:text/html',
    expectedResult: 'HTTP 400/415/422', priority: 'Critical', bugId: 'BUG-001', runner: 'Supertest', category: 'Security',
    run: async () => {
      const uri = 'data:text/html;base64,' + Buffer.from('<h1>hacked</h1>').toString('base64');
      const res = await request(app).post('/api/disease/analyze').set(H).send({ imageBase64: uri });
      assert.ok([400, 415, 422].includes(res.status), `HTML data URI accepted (${res.status})`);
      return `Rejected HTML data URI (${res.status})`;
    },
  });

  await rec.exec({
    id: 'TC-SCAN-056', module: SCAN, scenario: 'Reject javascript: URI in imageBase64',
    description: 'Block javascript: scheme in disease analyze', preconditions: 'Authenticated user',
    steps: 'POST /api/disease/analyze with imageBase64="javascript:alert(1)"', testData: 'javascript:alert(1)',
    expectedResult: 'HTTP 400/422', priority: 'Critical', bugId: 'BUG-001', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).post('/api/disease/analyze').set(H).send({ imageBase64: 'javascript:alert(1)' });
      assert.ok([400, 422].includes(res.status), `javascript: URI accepted (${res.status})`);
      return `Rejected javascript: URI (${res.status})`;
    },
  });

  await rec.exec({
    id: 'TC-SCAN-057', module: SCAN, scenario: 'Reject empty string imageBase64 when sent explicitly? (Symptom-only allowed)',
    description: 'When imageBase64 is omitted/empty and symptoms provided, allow symptom assessment',
    preconditions: 'Authenticated user', steps: 'POST /api/disease/analyze with symptoms only',
    testData: 'symptoms=["Yellowing leaves"]', expectedResult: 'HTTP 200 with symptom-based report',
    priority: 'High', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post('/api/disease/analyze').set(H).send({ plantSpecies: 'Pothos', symptoms: ['Yellowing leaves'] });
      assert.equal(res.status, 200);
      assert.ok(res.body.report?.diagnosisTitle);
      return `Symptom-only assessment succeeded: "${res.body.report.diagnosisTitle}"`;
    },
  });

  await rec.exec({
    id: 'TC-SCAN-058', module: SCAN, scenario: 'Rejected non-plant upload does NOT persist to health reports',
    description: 'Ensure rejected non-plant scan never pollutes DB history', preconditions: 'Authenticated user',
    steps: 'Count reports, submit nonplant_car.jpg, recount reports', testData: 'nonplant_car.jpg',
    expectedResult: 'Report count unchanged after rejection', priority: 'High', bugId: 'BUG-001', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const before = await request(app).get('/api/disease/reports').set(H);
      const countBefore = before.body.reports.length;
      const scan = await request(app).post('/api/disease/analyze').set(H).send({ imageBase64: loadImg('nonplant_car.jpg', 'image/jpeg'), imageMimeType: 'image/jpeg' });
      assert.ok([400, 422].includes(scan.status));
      const after = await request(app).get('/api/disease/reports').set(H);
      assert.equal(after.body.reports.length, countBefore);
      return `Report count unchanged (${countBefore})`;
    },
  });

  await rec.exec({
    id: 'TC-SCAN-059', module: SCAN, scenario: 'Rejected non-plant upload does NOT change plant healthStatus',
    description: 'Non-plant image linked to a healthy plant must not mark it attention_needed', preconditions: 'Healthy plant exists',
    steps: 'Submit nonplant_food_pizza.jpg with plantId, inspect plant', testData: 'nonplant_food_pizza.jpg',
    expectedResult: 'Plant stays healthy', priority: 'High', bugId: 'BUG-001', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const before = await request(app).get(`/api/plants/${ctx.plantId}`).set(H);
      const scan = await request(app).post('/api/disease/analyze').set(H).send({
        plantId: ctx.plantId, symptoms: ['Yellowing leaves'], imageBase64: loadImg('nonplant_food_pizza.jpg', 'image/jpeg'), imageMimeType: 'image/jpeg',
      });
      assert.ok([400, 422].includes(scan.status));
      const after = await request(app).get(`/api/plants/${ctx.plantId}`).set(H);
      assert.equal(after.body.plant.healthStatus, before.body.plant.healthStatus);
      return `Plant healthStatus preserved: ${after.body.plant.healthStatus}`;
    },
  });

  await rec.exec({
    id: 'TC-SCAN-060', module: SCAN, scenario: 'Accept valid HTTPS preset botanical image URL in analyze',
    description: 'Allow trusted preset plant URL without crashing binary validator', preconditions: 'Authenticated user',
    steps: 'POST /api/disease/analyze with Unsplash botanical preset URL', testData: 'BOTANICAL_PRESETS[0].url',
    expectedResult: 'HTTP 200 with report', priority: 'Medium', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const res = await request(app).post('/api/disease/analyze').set(H).send({
        plantSpecies: 'Peace Lily', symptoms: ['Brown tips'], imageBase64: BOTANICAL_PRESETS[0].url,
      });
      assert.equal(res.status, 200, `Got ${res.status}: ${res.body.error}`);
      return `Preset HTTPS URL accepted`;
    },
  });

  // =========================================================================
  // 5. PLANT IDENTIFICATION (35 test cases: TC-ID-001 .. 035)
  // =========================================================================
  const IDM = 'Plant Identification';

  const idMatchCases: Array<[string, string, string]> = [
    ['Monstera Deliciosa', 'houseplant', 'monstera'],
    ['Peace Lily', 'houseplant', 'peace lily'],
    ['Spathiphyllum', 'houseplant', 'peace lily'],
    ['Golden Pothos', 'houseplant', 'money plant'],
    ['Epipremnum aureum', 'houseplant', 'money plant'],
    ['Snake Plant', 'succulent', 'snake plant'],
    ['Sansevieria trifasciata', 'succulent', 'snake plant'],
    ['Fiddle Leaf Fig', 'foliage', 'fiddle leaf'],
    ['Ficus Lyrata', 'foliage', 'fiddle leaf'],
    ['Kitchen Basil', 'herb', 'basil'],
    ['Ocimum basilicum', 'herb', 'basil'],
    ['Roma Tomato', 'vegetable', 'tomato'],
    ['Solanum lycopersicum', 'vegetable', 'tomato'],
    ['Poblano Pepper', 'vegetable', 'pepper'],
    ['Capsicum annuum', 'vegetable', 'pepper'],
    ['Aloe Vera', 'succulent', 'aloe'],
    ['Jade Plant', 'succulent', 'jade'],
    ['Crassula ovata', 'succulent', 'jade'],
    ['Phalaenopsis Orchid', 'flower', 'orchid'],
    ['English Lavender', 'herb', 'lavender'],
    ['Boston Fern', 'foliage', 'fern'],
    ['Garden Rose', 'flower', 'rose'],
  ];

  for (let i = 0; i < idMatchCases.length; i++) {
    const [query, cat, expectedPreset] = idMatchCases[i];
    await rec.exec({
      id: `TC-ID-${pad(i + 1)}`, module: IDM,
      scenario: `Auto-identify image preset for "${query}"`,
      description: `suggestPlantImage resolves botanical preset matching "${expectedPreset}"`,
      preconditions: 'BOTANICAL_PRESETS loaded', steps: `Call suggestPlantImage("${query}", "${cat}")`,
      testData: `${query} (${cat})`, expectedResult: `Returns HTTPS preset URL for ${expectedPreset}`,
      priority: 'High', runner: 'Vitest', category: 'Functional',
      run: () => {
        const url = suggestPlantImage(query, cat);
        const preset = BOTANICAL_PRESETS.find((p) => p.url === url);
        assert.ok(preset, `No preset matched for ${query}`);
        assert.ok(preset.name.toLowerCase().includes(expectedPreset.split(' ')[0]), `Expected ${expectedPreset}, got ${preset.name}`);
        return `Matched preset "${preset.name}"`;
      },
    });
  }

  // Fallback category checks (023-030)
  const fallbackCats = ['houseplant', 'succulent', 'herb', 'vegetable', 'flower', 'foliage', 'bonsai', 'unknown_cat'];
  for (let i = 0; i < fallbackCats.length; i++) {
    const cat = fallbackCats[i];
    await rec.exec({
      id: `TC-ID-${pad(23 + i)}`, module: IDM,
      scenario: `Fallback botanical image for category "${cat}"`,
      description: 'getFallbackPlantImage always returns valid HTTPS image URL',
      preconditions: 'plantImages helper loaded', steps: `Call getFallbackPlantImage("${cat}")`,
      testData: cat, expectedResult: 'Valid https:// image URL',
      priority: 'Medium', runner: 'Vitest', category: 'Boundary',
      run: () => {
        const url = getFallbackPlantImage(cat);
        assert.ok(url.startsWith('https://'));
        return `Fallback URL: ${url.slice(0, 50)}...`;
      },
    });
  }

  // Encyclopedia search contract tests (031-035)
  const encQueries = ['Monstera Deliciosa', 'Snake Plant', 'Basil', 'Aloe Vera'];
  for (let i = 0; i < encQueries.length; i++) {
    const q = encQueries[i];
    await rec.exec({
      id: `TC-ID-${pad(31 + i)}`, module: IDM,
      scenario: `Encyclopedia search returns structured plant profile for "${q}"`,
      description: 'POST /api/encyclopedia/search matches frontend contract { plant, sources }',
      preconditions: 'Authenticated user', steps: `POST /api/encyclopedia/search with { query: "${q}" }`,
      testData: q, expectedResult: 'HTTP 200 with plant.speciesName, careRequirements, lightNeeds, toxicity',
      priority: 'High', bugId: 'BUG-015', runner: 'Supertest', category: 'Integration',
      run: async () => {
        const res = await request(app).post('/api/encyclopedia/search').set(H).send({ query: q });
        assert.equal(res.status, 200);
        assert.ok(res.body.plant?.speciesName, `Missing res.body.plant.speciesName! Got keys: ${Object.keys(res.body).join(',')}`);
        assert.ok(res.body.plant?.careRequirements?.watering);
        assert.ok(res.body.plant?.lightNeeds?.preference);
        assert.ok(res.body.plant?.toxicity);
        return `Returned structured encyclopedia entry: ${res.body.plant.speciesName}`;
      },
    });
  }

  await rec.exec({
    id: 'TC-ID-035', module: IDM, scenario: 'Encyclopedia search rejects empty query (400)',
    description: 'Reject blank encyclopedia query', preconditions: 'Authenticated user',
    steps: 'POST /api/encyclopedia/search with { query: "" }', testData: '{query:""}',
    expectedResult: 'HTTP 400 Bad Request', priority: 'Medium', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/encyclopedia/search').set(H).send({ query: '' });
      assert.equal(res.status, 400);
      return `HTTP 400: ${res.body.error}`;
    },
  });

  // =========================================================================
  // 6. PLANT DISEASE DETECTION (35 test cases: TC-DIS-001 .. 035)
  // =========================================================================
  const DIS = 'Plant Disease Detection';

  const symptomCases: Array<{ n: number; sym: string[]; titleRx: RegExp; sev: string; label: string }> = [
    { n: 1, sym: ['Yellowing leaves (chlorosis)'], titleRx: /overwater|drainage|chlorosis/i, sev: 'moderate', label: 'Yellowing leaves' },
    { n: 2, sym: ['Drooping or wilting stems'], titleRx: /overwater|drainage/i, sev: 'moderate', label: 'Drooping stems' },
    { n: 3, sym: ['Mushy stem base / foul odor'], titleRx: /overwater|drainage|rot/i, sev: 'moderate', label: 'Mushy stem base' },
    { n: 4, sym: ['Brown or crispy leaf tips'], titleRx: /humidity|hydration|dry/i, sev: 'mild', label: 'Brown crispy tips' },
    { n: 5, sym: ['Dry papery leaves'], titleRx: /humidity|hydration|dry/i, sev: 'mild', label: 'Dry leaves' },
    { n: 6, sym: ['Dark circular leaf spots'], titleRx: /fungal|spot|mildew/i, sev: 'moderate', label: 'Dark circular spots' },
    { n: 7, sym: ['White powdery film on foliage'], titleRx: /fungal|mildew/i, sev: 'moderate', label: 'White powdery film' },
    { n: 8, sym: ['Mold growth on leaves'], titleRx: /fungal|mildew/i, sev: 'moderate', label: 'Mold growth' },
    { n: 9, sym: ['Fine web-like filaments'], titleRx: /pest|mite|insect/i, sev: 'moderate', label: 'Spider mite webbing' },
    { n: 10, sym: ['Sticky residue or honeydew', 'bugs on underside'], titleRx: /pest|aphid|insect/i, sev: 'moderate', label: 'Aphids & honeydew' },
    { n: 11, sym: ['Aphids clustering on buds'], titleRx: /pest|insect/i, sev: 'moderate', label: 'Aphid cluster' },
    { n: 12, sym: ['Spider mites visible'], titleRx: /pest|mite|insect/i, sev: 'moderate', label: 'Spider mites' },
    { n: 13, sym: ['Curling new leaves'], titleRx: /acclimation|nutrient|stress|environment/i, sev: 'mild', label: 'General leaf curl' },
    { n: 14, sym: ['Premature flower drop'], titleRx: /acclimation|nutrient|stress|environment/i, sev: 'mild', label: 'Flower drop' },
    { n: 15, sym: [], titleRx: /acclimation|nutrient|stress|environment/i, sev: 'mild', label: 'No symptoms selected' },
  ];

  for (const sc of symptomCases) {
    await rec.exec({
      id: `TC-DIS-${pad(sc.n)}`, module: DIS,
      scenario: `Diagnose symptom: ${sc.label}`,
      description: 'Verify rule/AI diagnostic classification, severity, safe treatments, and disclaimer',
      preconditions: 'Authenticated user',
      steps: 'POST /api/disease/analyze with symptoms list',
      testData: JSON.stringify(sc.sym),
      expectedResult: `HTTP 200 matching ${sc.titleRx}, severity="${sc.sev}", safeTreatments non-empty`,
      priority: sc.n <= 12 ? 'Critical' : 'Medium',
      remarks: aiNote, runner: 'Supertest', category: 'Functional',
      run: async () => {
        const res = await request(app).post('/api/disease/analyze').set(H).send({
          plantSpecies: 'Ficus Lyrata', symptoms: sc.sym, affectedParts: ['Leaves'], durationDays: 5,
        });
        assert.equal(res.status, 200);
        const rep = res.body.report;
        assert.match(rep.diagnosisTitle, sc.titleRx);
        assert.equal(rep.severity, sc.sev);
        assert.ok(rep.safeTreatments.length > 0);
        assert.ok(rep.preventiveTips.length > 0);
        assert.ok(rep.visualObservations.length > 0);
        assert.ok(rep.possibleCauses.length > 0);
        assert.ok(rep.expertDisclaimer.length > 20);
        return `"${rep.diagnosisTitle}" (${rep.severity})`;
      },
    });
  }

  // Linked plant updates healthStatus, ownership checks, report retrieval, organic safety (016-035)
  const speciesList = ['Monstera Deliciosa', 'Solanum lycopersicum', 'Ocimum basilicum', 'Sansevieria', 'Rosa chinensis', 'Citrus limon', 'Capsicum annuum', 'Mentha spicata'];
  for (let i = 0; i < speciesList.length; i++) {
    await rec.exec({
      id: `TC-DIS-${pad(16 + i)}`, module: DIS,
      scenario: `Species-aware diagnostic report for ${speciesList[i]}`,
      description: 'Ensure plantSpecies is preserved verbatim in returned report',
      preconditions: 'Authenticated user', steps: 'POST /api/disease/analyze with species',
      testData: speciesList[i], expectedResult: 'report.plantSpecies matches input',
      priority: 'Medium', runner: 'Supertest', category: 'Functional',
      run: async () => {
        const res = await request(app).post('/api/disease/analyze').set(H).send({
          plantSpecies: speciesList[i], symptoms: ['Brown tips'], affectedParts: ['Leaf tips'], durationDays: 3,
        });
        assert.equal(res.status, 200);
        assert.equal(res.body.report.plantSpecies, speciesList[i]);
        return `Species preserved: ${res.body.report.plantSpecies}`;
      },
    });
  }

  await rec.exec({
    id: 'TC-DIS-024', module: DIS, scenario: 'String symptom normalized into array',
    description: 'Accept symptom passed as string instead of array', preconditions: 'Authenticated user',
    steps: 'POST /api/disease/analyze with symptoms: "yellow leaves"', testData: '"yellow leaves"',
    expectedResult: 'HTTP 200 with report.symptoms as array', priority: 'Medium', runner: 'Supertest', category: 'Boundary',
    run: async () => {
      const res = await request(app).post('/api/disease/analyze').set(H).send({ plantSpecies: 'Fern', symptoms: 'yellow leaves' });
      assert.equal(res.status, 200);
      assert.ok(Array.isArray(res.body.report.symptoms));
      return `Normalized to array length ${res.body.report.symptoms.length}`;
    },
  });

  await rec.exec({
    id: 'TC-DIS-025', module: DIS, scenario: 'Moderate diagnosis flags linked plant as attention_needed',
    description: 'Linking plantId on moderate/severe report updates plant healthStatus', preconditions: 'Plant exists',
    steps: 'POST /api/disease/analyze with plantId and yellowing symptom', testData: ctx.plantId,
    expectedResult: 'Plant healthStatus becomes attention_needed', priority: 'High', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const p = await request(app).post('/api/plants').set(H).send({ name: 'Diag Test Plant', species: 'Pothos' });
      const pid = p.body.plant.id;
      const res = await request(app).post('/api/disease/analyze').set(H).send({ plantId: pid, plantSpecies: 'Pothos', symptoms: ['Yellowing leaves'] });
      assert.equal(res.status, 200);
      const after = await request(app).get(`/api/plants/${pid}`).set(H);
      assert.equal(after.body.plant.healthStatus, 'attention_needed');
      return `Plant healthStatus updated to attention_needed`;
    },
  });

  await rec.exec({
    id: 'TC-DIS-026', module: DIS, scenario: 'Mild diagnosis does not downgrade plant to attention_needed',
    description: 'Mild dry tip report keeps healthy status intact', preconditions: 'Healthy plant',
    steps: 'POST /api/disease/analyze with brown tips on healthy plant', testData: 'Brown tips',
    expectedResult: 'Plant remains healthy', priority: 'Medium', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const p = await request(app).post('/api/plants').set(H).send({ name: 'Mild Plant', species: 'Calathea' });
      const pid = p.body.plant.id;
      const res = await request(app).post('/api/disease/analyze').set(H).send({ plantId: pid, plantSpecies: 'Calathea', symptoms: ['Brown tips'] });
      assert.equal(res.body.report.severity, 'mild');
      const after = await request(app).get(`/api/plants/${pid}`).set(H);
      assert.equal(after.body.plant.healthStatus, 'healthy');
      return `Plant remained healthy on mild diagnosis`;
    },
  });

  await rec.exec({
    id: 'TC-DIS-027', module: DIS, scenario: 'List all health reports for user',
    description: 'GET /api/disease/reports returns sorted array of user reports', preconditions: 'Reports created',
    steps: 'GET /api/disease/reports', testData: 'Bearer token',
    expectedResult: 'HTTP 200 with non-empty reports array', priority: 'High', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).get('/api/disease/reports').set(H);
      assert.equal(res.status, 200);
      assert.ok(res.body.reports.length > 0);
      return `Retrieved ${res.body.reports.length} reports`;
    },
  });

  await rec.exec({
    id: 'TC-DIS-028', module: DIS, scenario: 'Filter health reports by plantId',
    description: 'GET /api/disease/reports?plantId= returns only matching reports', preconditions: 'Reports linked to plantId',
    steps: 'GET /api/disease/reports?plantId=<id>', testData: 'plantId filter',
    expectedResult: 'All returned reports match requested plantId', priority: 'Medium', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const p = await request(app).post('/api/plants').set(H).send({ name: 'Filter Plant', species: 'Basil' });
      const pid = p.body.plant.id;
      await request(app).post('/api/disease/analyze').set(H).send({ plantId: pid, symptoms: ['White powdery film'] });
      const res = await request(app).get(`/api/disease/reports?plantId=${pid}`).set(H);
      assert.equal(res.status, 200);
      assert.ok(res.body.reports.length >= 1);
      assert.ok(res.body.reports.every((r: any) => r.plantId === pid));
      return `Filtered ${res.body.reports.length} matching report(s)`;
    },
  });

  await rec.exec({
    id: 'TC-DIS-029', module: DIS, scenario: 'Safe treatments exclude hazardous restricted pesticides',
    description: 'Verify non-toxic cultural remedies first', preconditions: 'Authenticated user',
    steps: 'Check safeTreatments for pest diagnosis', testData: 'Spider mites',
    expectedResult: 'No mention of banned/restricted pesticides (paraquat, DDT, etc.)', priority: 'High', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post('/api/disease/analyze').set(H).send({ symptoms: ['Spider mites', 'webbing'] });
      const txt = JSON.stringify(res.body.report.safeTreatments);
      assert.ok(!/paraquat|ddt|chlorpyrifos|aldicarb/i.test(txt));
      return `Treatments contain only safe organic/cultural actions`;
    },
  });

  await rec.exec({
    id: 'TC-DIS-030', module: DIS, scenario: 'Combined disease image + symptoms succeeds',
    description: 'Analyze diseased_leaf_spots.jpg with matching symptoms', preconditions: 'Fixture exists',
    steps: 'POST /api/disease/analyze with diseased_leaf_spots.jpg', testData: 'diseased_leaf_spots.jpg',
    expectedResult: 'HTTP 200 fungal leaf spot hypothesis', priority: 'Critical', remarks: aiNote, runner: 'Supertest', category: 'Integration',
    run: async () => {
      const res = await request(app).post('/api/disease/analyze').set(H).send({
        plantSpecies: 'Rosa', symptoms: ['Dark circular leaf spots'], imageBase64: loadImg('diseased_leaf_spots.jpg', 'image/jpeg'), imageMimeType: 'image/jpeg',
      });
      assert.equal(res.status, 200, `Got ${res.status}: ${res.body.error}`);
      assert.match(res.body.report.diagnosisTitle, /fungal|spot/i);
      return `"${res.body.report.diagnosisTitle}"`;
    },
  });

  await rec.exec({
    id: 'TC-DIS-031', module: DIS, scenario: 'Negative durationDays handled/rejected cleanly',
    description: 'Verify negative durationDays does not break diagnostic engine', preconditions: 'Authenticated user',
    steps: 'POST /api/disease/analyze with durationDays: -5', testData: 'durationDays=-5',
    expectedResult: 'HTTP 400 or clamped to >= 0', priority: 'Low', bugId: 'BUG-012', runner: 'Supertest', category: 'Boundary',
    run: async () => {
      const res = await request(app).post('/api/disease/analyze').set(H).send({ symptoms: ['Brown tips'], durationDays: -5 });
      assert.ok(res.status === 400 || (res.status === 200 && res.body.report.durationDays >= 0), `Negative duration persisted: ${res.body.report?.durationDays}`);
      return `Status ${res.status}, safe durationDays`;
    },
  });

  await rec.exec({
    id: 'TC-DIS-032', module: DIS, scenario: 'Zero durationDays boundary accepted',
    description: 'Allow brand-new symptom observed today (0 days)', preconditions: 'Authenticated user',
    steps: 'POST /api/disease/analyze with durationDays: 0', testData: 'durationDays=0',
    expectedResult: 'HTTP 200 with durationDays===0', priority: 'Low', runner: 'Supertest', category: 'Boundary',
    run: async () => {
      const res = await request(app).post('/api/disease/analyze').set(H).send({ symptoms: ['Brown tips'], durationDays: 0 });
      assert.equal(res.status, 200);
      assert.equal(res.body.report.durationDays, 0);
      return `Accepted durationDays=0`;
    },
  });

  await rec.exec({
    id: 'TC-DIS-033', module: DIS, scenario: 'All reports include expertDisclaimer & isConclusive flag',
    description: 'Scientific transparency contract check', preconditions: 'Authenticated user',
    steps: 'Check report schema fields', testData: 'Standard report',
    expectedResult: 'typeof isConclusive === "boolean" && expertDisclaimer non-empty', priority: 'High', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post('/api/disease/analyze').set(H).send({ symptoms: ['Yellowing leaves'] });
      assert.equal(typeof res.body.report.isConclusive, 'boolean');
      assert.ok(res.body.report.expertDisclaimer.length > 20);
      return `Schema transparency fields verified`;
    },
  });

  await rec.exec({
    id: 'TC-DIS-034', module: DIS, scenario: 'Reject linking diagnosis to another user\'s plantId',
    description: 'IDOR protection on /api/disease/analyze plantId', preconditions: 'Two separate users',
    steps: 'User A attempts to diagnose with User B plantId', testData: 'Foreign plantId',
    expectedResult: 'HTTP 403 or 404 without mutating User B plant', priority: 'Critical', bugId: 'BUG-008', runner: 'Supertest', category: 'Security',
    run: async () => {
      const demoPlant = store.getPlantsByUser('usr_gardener_01')[0];
      const res = await request(app).post('/api/disease/analyze').set(H).send({ plantId: demoPlant.id, symptoms: ['Yellowing leaves'] });
      assert.ok([403, 404].includes(res.status), `IDOR allowed! Got ${res.status}`);
      return `Blocked foreign plantId (${res.status})`;
    },
  });

  await rec.exec({
    id: 'TC-DIS-035', module: DIS, scenario: 'Unauthenticated disease analysis rejected (401)',
    description: 'Protect AI diagnostic endpoint', preconditions: 'No token',
    steps: 'POST /api/disease/analyze with no Authorization header', testData: 'No token',
    expectedResult: 'HTTP 401 Unauthorized', priority: 'Critical', bugId: 'BUG-002', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).post('/api/disease/analyze').send({ symptoms: ['Yellowing leaves'] });
      assert.equal(res.status, 401, `Expected 401, got ${res.status}`);
      return `HTTP 401 Unauthorized`;
    },
  });
}
