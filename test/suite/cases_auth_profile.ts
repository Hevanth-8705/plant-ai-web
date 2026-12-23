import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import type { Express } from 'express';
import { SuiteRecorder } from './runner.ts';
import { loginSchema, registerSchema, forgotPasswordSchema } from '../../src/schemas/authSchemas.ts';
import { store } from '../../server/store.ts';

const pad = (n: number) => String(n).padStart(3, '0');

export async function runAuthProfileSuite(rec: SuiteRecorder, app: Express, ctx: { jwtSecret: string }) {
  const registeredUsers: Array<{ email: string; password: string; token: string; id: string }> = [];
  const uniq = (tag: string) => `${tag}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}@plantpal-test.io`;

  // =========================================================================
  // 1. AUTHENTICATION AND REGISTRATION (45 test cases: TC-AUTH-001 .. 045)
  // =========================================================================
  const AUTH = 'Authentication and Registration';

  // Schema unit tests (001-016)
  const schemaCases: Array<{
    n: number; scenario: string; desc: string; data: any; expectOk: boolean;
    priority: 'Critical' | 'High' | 'Medium' | 'Low'; bugId?: string; remarks?: string; cat?: any;
  }> = [
    { n: 1, scenario: 'Valid registration schema', desc: 'All valid fields accepted by Zod registerSchema', data: { name: 'Maya Green', email: 'maya@example.com', password: 'Password123', confirmPassword: 'Password123', gardenType: 'Balcony', acceptTerms: true }, expectOk: true, priority: 'Critical', cat: 'Functional' },
    { n: 2, scenario: 'Empty name rejected', desc: 'Reject blank full name', data: { name: '', email: 'a@b.com', password: 'Password1', confirmPassword: 'Password1', acceptTerms: true }, expectOk: false, priority: 'High', cat: 'Negative' },
    { n: 3, scenario: 'Whitespace-only name rejected', desc: 'Reject spaces-only full name after trim', data: { name: '    ', email: 'a@b.com', password: 'Password1', confirmPassword: 'Password1', acceptTerms: true }, expectOk: false, priority: 'Medium', cat: 'Boundary' },
    { n: 4, scenario: 'Single-char name rejected', desc: 'Enforce minimum 2 character name', data: { name: 'A', email: 'a@b.com', password: 'Password1', confirmPassword: 'Password1', acceptTerms: true }, expectOk: false, priority: 'Medium', cat: 'Boundary' },
    { n: 5, scenario: '2-char name accepted', desc: 'Minimum boundary length for name (2 chars)', data: { name: 'Al', email: 'al@b.com', password: 'Password1', confirmPassword: 'Password1', acceptTerms: true }, expectOk: true, priority: 'Low', cat: 'Boundary' },
    { n: 6, scenario: '50-char name accepted', desc: 'Maximum boundary length for name (50 chars)', data: { name: 'A'.repeat(50), email: 'max@b.com', password: 'Password1', confirmPassword: 'Password1', acceptTerms: true }, expectOk: true, priority: 'Low', cat: 'Boundary' },
    { n: 7, scenario: '51-char name rejected', desc: 'Reject full name exceeding 50 characters', data: { name: 'A'.repeat(51), email: 'over@b.com', password: 'Password1', confirmPassword: 'Password1', acceptTerms: true }, expectOk: false, priority: 'Medium', cat: 'Boundary' },
    { n: 8, scenario: 'Empty email rejected', desc: 'Reject blank email address', data: { name: 'Flora', email: '', password: 'Password1', confirmPassword: 'Password1', acceptTerms: true }, expectOk: false, priority: 'Critical', cat: 'Negative' },
    { n: 9, scenario: 'Invalid email format rejected', desc: 'Reject email missing @ and domain', data: { name: 'Flora', email: 'not-an-email', password: 'Password1', confirmPassword: 'Password1', acceptTerms: true }, expectOk: false, priority: 'High', cat: 'Negative' },
    { n: 10, scenario: 'Email missing TLD rejected', desc: 'Reject email like user@domain', data: { name: 'Flora', email: 'user@domain', password: 'Password1', confirmPassword: 'Password1', acceptTerms: true }, expectOk: false, priority: 'Medium', cat: 'Negative' },
    { n: 11, scenario: 'Email with surrounding spaces trimmed', desc: 'Trim whitespace around valid email', data: { name: 'Flora', email: '  flora@example.com  ', password: 'Password1', confirmPassword: 'Password1', acceptTerms: true }, expectOk: true, priority: 'Medium', cat: 'Boundary' },
    { n: 12, scenario: 'Short password (<6 chars) rejected', desc: 'Reject 5-character password', data: { name: 'Flora', email: 'f@example.com', password: '12345', confirmPassword: '12345', acceptTerms: true }, expectOk: false, priority: 'Critical', cat: 'Boundary' },
    { n: 13, scenario: '6-char password boundary accepted', desc: 'Accept minimum 6-char password', data: { name: 'Flora', email: 'f@example.com', password: '123456', confirmPassword: '123456', acceptTerms: true }, expectOk: true, priority: 'Medium', cat: 'Boundary' },
    { n: 14, scenario: 'Password confirmation mismatch rejected', desc: 'Reject when confirmPassword differs from password', data: { name: 'Flora', email: 'f@example.com', password: 'Password123', confirmPassword: 'Password456', acceptTerms: true }, expectOk: false, priority: 'Critical', cat: 'Negative' },
    { n: 15, scenario: 'Unchecked Terms of Service rejected', desc: 'acceptTerms must be true to register', data: { name: 'Flora', email: 'f@example.com', password: 'Password123', confirmPassword: 'Password123', acceptTerms: false }, expectOk: false, priority: 'High', bugId: 'BUG-010', remarks: 'Schema used z.boolean() instead of z.literal(true)', cat: 'Negative' },
    { n: 16, scenario: 'Forgot password schema rejects invalid email', desc: 'Reject malformed email in forgotPasswordSchema', data: { email: 'bad@' }, expectOk: false, priority: 'Medium', cat: 'Negative' },
  ];

  for (const sc of schemaCases) {
    await rec.exec({
      id: `TC-AUTH-${pad(sc.n)}`,
      module: AUTH,
      scenario: sc.scenario,
      description: sc.desc,
      preconditions: 'Zod authSchemas loaded',
      steps: 'Parse input payload with authSchema.safeParse()',
      testData: JSON.stringify(sc.data),
      expectedResult: sc.expectOk ? 'Schema validation succeeds (success === true)' : 'Schema validation fails (success === false)',
      priority: sc.priority,
      bugId: sc.bugId,
      remarks: sc.remarks,
      runner: 'Vitest',
      category: sc.cat,
      run: () => {
        const res = sc.n === 16 ? forgotPasswordSchema.safeParse(sc.data) : registerSchema.safeParse(sc.data);
        assert.equal(res.success, sc.expectOk, `Expected success=${sc.expectOk} got ${res.success}`);
        return `safeParse returned success=${res.success}`;
      },
    });
  }

  // API registration tests (017-045)
  const mainEmail = uniq('reg.main');
  await rec.exec({
    id: 'TC-AUTH-017', module: AUTH, scenario: 'Register new user via API',
    description: 'POST /api/auth/register creates user, hashes password, returns 201 + JWT',
    preconditions: 'Email not previously registered',
    steps: 'Send POST /api/auth/register with valid name, email, password',
    testData: mainEmail,
    expectedResult: 'HTTP 201 with user object (no passwordHash) and valid JWT token',
    priority: 'Critical', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'Elena Botanist', email: mainEmail, password: 'StrongPassword9!', gardenType: 'Indoor Foliage', experienceLevel: 'beginner',
      });
      assert.equal(res.status, 201);
      assert.ok(res.body.user?.id);
      assert.equal(res.body.user.passwordHash, undefined, 'passwordHash must not be exposed');
      assert.ok(res.body.token);
      registeredUsers.push({ email: mainEmail, password: 'StrongPassword9!', token: res.body.token, id: res.body.user.id });
      return `HTTP 201, created user ${res.body.user.id}, JWT issued, no passwordHash leaked`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-018', module: AUTH, scenario: 'Password stored as bcrypt hash',
    description: 'Verify stored password is a bcrypt hash ($2a/$2b), never plaintext',
    preconditions: 'User created in TC-AUTH-017',
    steps: 'Inspect store.findUserByEmail(email).passwordHash',
    testData: mainEmail,
    expectedResult: 'passwordHash starts with $2 and does not equal plaintext',
    priority: 'Critical', runner: 'Vitest', category: 'Security',
    run: () => {
      const u = store.findUserByEmail(mainEmail);
      assert.ok(u?.passwordHash);
      assert.ok(u.passwordHash.startsWith('$2'));
      assert.notEqual(u.passwordHash, 'StrongPassword9!');
      return `Stored hash prefix: ${u.passwordHash.slice(0, 7)}`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-019', module: AUTH, scenario: 'Duplicate email registration rejected (409)',
    description: 'Prevent creating second account with same email',
    preconditions: 'Account exists for mainEmail',
    steps: 'POST /api/auth/register with existing email',
    testData: mainEmail,
    expectedResult: 'HTTP 409 Conflict with descriptive error',
    priority: 'Critical', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/auth/register').send({ name: 'Duplicate', email: mainEmail, password: 'Password123' });
      assert.equal(res.status, 409);
      assert.ok(res.body.error);
      return `HTTP 409: ${res.body.error}`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-020', module: AUTH, scenario: 'Case-insensitive duplicate email rejected',
    description: 'Email uniqueness must be case-insensitive',
    preconditions: 'Account exists for lowercase mainEmail',
    steps: 'POST /api/auth/register with UPPERCASE email',
    testData: mainEmail.toUpperCase(),
    expectedResult: 'HTTP 409 Conflict',
    priority: 'High', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/auth/register').send({ name: 'Upper Dup', email: mainEmail.toUpperCase(), password: 'Password123' });
      assert.equal(res.status, 409);
      return `HTTP 409 on uppercase variant`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-021', module: AUTH, scenario: 'Missing name returns 400',
    description: 'Reject registration missing name field', preconditions: 'API running',
    steps: 'POST /api/auth/register without name', testData: '{email, password}',
    expectedResult: 'HTTP 400 Bad Request', priority: 'High', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/auth/register').send({ email: uniq('noname'), password: 'Password123' });
      assert.equal(res.status, 400);
      return `HTTP 400: ${res.body.error}`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-022', module: AUTH, scenario: 'Missing email returns 400',
    description: 'Reject registration missing email field', preconditions: 'API running',
    steps: 'POST /api/auth/register without email', testData: '{name, password}',
    expectedResult: 'HTTP 400 Bad Request', priority: 'High', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/auth/register').send({ name: 'No Email', password: 'Password123' });
      assert.equal(res.status, 400);
      return `HTTP 400: ${res.body.error}`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-023', module: AUTH, scenario: 'Missing password returns 400',
    description: 'Reject registration missing password field', preconditions: 'API running',
    steps: 'POST /api/auth/register without password', testData: '{name, email}',
    expectedResult: 'HTTP 400 Bad Request', priority: 'High', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/auth/register').send({ name: 'No Pwd', email: uniq('nopwd') });
      assert.equal(res.status, 400);
      return `HTTP 400: ${res.body.error}`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-024', module: AUTH, scenario: 'Short password rejected by backend (400)',
    description: 'Backend enforces password length >= 6', preconditions: 'API running',
    steps: 'POST /api/auth/register with password="123"', testData: 'password="123"',
    expectedResult: 'HTTP 400 Bad Request', priority: 'Critical', runner: 'Supertest', category: 'Boundary',
    run: async () => {
      const res = await request(app).post('/api/auth/register').send({ name: 'Short Pwd', email: uniq('short'), password: '123' });
      assert.equal(res.status, 400);
      return `HTTP 400: ${res.body.error}`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-025', module: AUTH, scenario: 'Invalid email format rejected by backend (400)',
    description: 'Backend rejects malformed email strings even if client validation bypassed', preconditions: 'API running',
    steps: 'POST /api/auth/register with email="not-an-email"', testData: 'email="not-an-email"',
    expectedResult: 'HTTP 400 Bad Request', priority: 'High', bugId: 'BUG-010', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).post('/api/auth/register').send({ name: 'Bad Email', email: 'not-an-email', password: 'Password123' });
      assert.equal(res.status, 400, `Expected 400 for invalid email, got ${res.status}`);
      return `HTTP 400: ${res.body.error}`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-026', module: AUTH, scenario: 'Non-string password rejected cleanly (400)',
    description: 'Reject array/object/number password without HTTP 500 crash', preconditions: 'API running',
    steps: 'POST /api/auth/register with password: 123456', testData: 'password=123456',
    expectedResult: 'HTTP 400 Bad Request (no 500 error)', priority: 'High', bugId: 'BUG-010', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/auth/register').send({ name: 'Num Pwd', email: uniq('numpwd'), password: 123456 });
      assert.equal(res.status, 400, `Expected 400, got ${res.status}`);
      return `HTTP 400: ${res.body.error}`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-027', module: AUTH, scenario: 'Array password rejected cleanly (400)',
    description: 'Reject password passed as array of 6 items', preconditions: 'API running',
    steps: 'POST /api/auth/register with password: [1,2,3,4,5,6]', testData: 'password=[1,2,3,4,5,6]',
    expectedResult: 'HTTP 400 Bad Request', priority: 'High', bugId: 'BUG-010', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).post('/api/auth/register').send({ name: 'Arr Pwd', email: uniq('arrpwd'), password: [1, 2, 3, 4, 5, 6] });
      assert.equal(res.status, 400, `Expected 400, got ${res.status}`);
      return `HTTP 400: ${res.body.error}`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-028', module: AUTH, scenario: 'Whitespace-only name rejected by backend (400)',
    description: 'Reject name consisting only of spaces', preconditions: 'API running',
    steps: 'POST /api/auth/register with name="   "', testData: 'name="   "',
    expectedResult: 'HTTP 400 Bad Request', priority: 'Medium', bugId: 'BUG-010', runner: 'Supertest', category: 'Boundary',
    run: async () => {
      const res = await request(app).post('/api/auth/register').send({ name: '   ', email: uniq('blankname'), password: 'Password123' });
      assert.equal(res.status, 400, `Expected 400, got ${res.status}`);
      return `HTTP 400: ${res.body.error}`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-029', module: AUTH, scenario: 'Oversized name (>50 chars) rejected by backend',
    description: 'Enforce upper length limit on user name', preconditions: 'API running',
    steps: 'POST /api/auth/register with 120-char name', testData: 'name.length=120',
    expectedResult: 'HTTP 400 Bad Request', priority: 'Medium', bugId: 'BUG-010', runner: 'Supertest', category: 'Boundary',
    run: async () => {
      const res = await request(app).post('/api/auth/register').send({ name: 'X'.repeat(120), email: uniq('longname'), password: 'Password123' });
      assert.equal(res.status, 400, `Expected 400, got ${res.status}`);
      return `HTTP 400: ${res.body.error}`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-030', module: AUTH, scenario: 'Empty request body returns 400',
    description: 'Reject empty JSON object on register', preconditions: 'API running',
    steps: 'POST /api/auth/register with {}', testData: '{}',
    expectedResult: 'HTTP 400 Bad Request', priority: 'High', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/auth/register').send({});
      assert.equal(res.status, 400);
      return `HTTP 400`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-031', module: AUTH, scenario: 'Email normalized to lowercase on register',
    description: 'Store trimmed lowercase email', preconditions: 'API running',
    steps: 'POST /api/auth/register with MixedCase email & spaces', testData: '  MiXeD.Case@PlantPal.IO ',
    expectedResult: 'Returned user.email is lowercase and trimmed', priority: 'Medium', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const raw = `  MiXeD.${Date.now()}@PlantPal-Test.IO  `;
      const res = await request(app).post('/api/auth/register').send({ name: 'Mixed Case', email: raw, password: 'Password123' });
      assert.equal(res.status, 201);
      assert.equal(res.body.user.email, raw.trim().toLowerCase());
      return `Normalized email: ${res.body.user.email}`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-032', module: AUTH, scenario: 'Default gardenType assigned when omitted',
    description: 'New user receives default gardenType when not supplied', preconditions: 'API running',
    steps: 'POST /api/auth/register without gardenType', testData: 'gardenType omitted',
    expectedResult: 'user.gardenType is non-empty string', priority: 'Low', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post('/api/auth/register').send({ name: 'Default G', email: uniq('defg'), password: 'Password123' });
      assert.equal(res.status, 201);
      assert.ok(res.body.user.gardenType && res.body.user.gardenType.length > 0);
      return `Default gardenType: ${res.body.user.gardenType}`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-033', module: AUTH, scenario: 'Custom experienceLevel persisted on register',
    description: 'Verify valid experienceLevel values persist', preconditions: 'API running',
    steps: 'POST /api/auth/register with experienceLevel="experienced"', testData: 'experienced',
    expectedResult: 'user.experienceLevel === "experienced"', priority: 'Low', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post('/api/auth/register').send({ name: 'Pro Grower', email: uniq('pro'), password: 'Password123', experienceLevel: 'experienced' });
      assert.equal(res.status, 201);
      assert.equal(res.body.user.experienceLevel, 'experienced');
      return `experienceLevel=${res.body.user.experienceLevel}`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-034', module: AUTH, scenario: 'Starter plant seeded for newly registered user',
    description: 'New accounts start with a starter Peace Lily plant', preconditions: 'API running',
    steps: 'Register user, then GET /api/plants with returned JWT', testData: 'New account JWT',
    expectedResult: 'User has 1 starter plant owned by their userId', priority: 'Medium', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const reg = await request(app).post('/api/auth/register').send({ name: 'Starter User', email: uniq('start'), password: 'Password123' });
      assert.equal(reg.status, 201);
      const plantsRes = await request(app).get('/api/plants').set('Authorization', `Bearer ${reg.body.token}`);
      assert.equal(plantsRes.status, 200);
      assert.ok(plantsRes.body.plants.length >= 1);
      assert.equal(plantsRes.body.plants[0].userId, reg.body.user.id);
      return `Starter plant count: ${plantsRes.body.plants.length}`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-035', module: AUTH, scenario: 'Register JWT is cryptographically valid',
    description: 'Verify returned JWT decodes with expected id & email claims', preconditions: 'User registered',
    steps: 'jwt.verify(token, JWT_SECRET)', testData: 'Token from TC-AUTH-017',
    expectedResult: 'Decoded claims match registered user id and email with exp > iat', priority: 'Critical', runner: 'Vitest', category: 'Security',
    run: () => {
      const u = registeredUsers[0];
      assert.ok(u);
      const decoded = jwt.verify(u.token, ctx.jwtSecret) as any;
      assert.equal(decoded.id, u.id);
      assert.equal(decoded.email, u.email);
      assert.ok(decoded.exp > decoded.iat);
      return `Verified JWT claims for ${decoded.id}`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-036', module: AUTH, scenario: 'Register ignores injected privilege/xp fields',
    description: 'Attempt to inject level=99, xp=99999 on register', preconditions: 'API running',
    steps: 'POST /api/auth/register with extra level/xp/id fields', testData: '{level:99, xp:99999, id:"admin"}',
    expectedResult: 'Server ignores injected id/level/xp', priority: 'High', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).post('/api/auth/register').send({
        id: 'admin', name: 'Injector', email: uniq('inj'), password: 'Password123', level: 99, xp: 99999,
      });
      assert.equal(res.status, 201);
      assert.notEqual(res.body.user.id, 'admin');
      assert.notEqual(res.body.user.level, 99);
      assert.notEqual(res.body.user.xp, 99999);
      return `Ignored injected fields; assigned id=${res.body.user.id}`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-037', module: AUTH, scenario: 'XSS script tags neutralized in user name',
    description: 'Verify registering with script payload does not cause execution/crash', preconditions: 'API running',
    steps: 'POST /api/auth/register with <script>alert(1)</script> name', testData: 'name="<script>alert(1)</script>"',
    expectedResult: 'Rejected (400) or safely escaped without raw <script> tag', priority: 'High', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).post('/api/auth/register').send({ name: '<script>alert(1)</script>', email: uniq('xss'), password: 'Password123' });
      assert.ok(res.status === 400 || (res.status === 201 && !String(res.body.user.name).includes('<script>')), `Got raw script in response status=${res.status}`);
      return `Status ${res.status}, sanitized safely`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-038', module: AUTH, scenario: 'Unicode international name accepted',
    description: 'Support accented and non-ASCII names', preconditions: 'API running',
    steps: 'POST /api/auth/register with name="Renée Müller"', testData: 'Renée Müller',
    expectedResult: 'HTTP 201 preserving Unicode name', priority: 'Low', runner: 'Supertest', category: 'Boundary',
    run: async () => {
      const res = await request(app).post('/api/auth/register').send({ name: 'Renée Müller', email: uniq('uni'), password: 'Password123' });
      assert.equal(res.status, 201);
      assert.equal(res.body.user.name, 'Renée Müller');
      return `Stored Unicode name: ${res.body.user.name}`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-039', module: AUTH, scenario: 'Password with special symbols accepted',
    description: 'Verify complex password symbols work with bcrypt', preconditions: 'API running',
    steps: 'Register and verify login with symbols !@#$%^&*()', testData: 'P@$$w0rd!#%^&*()',
    expectedResult: 'HTTP 201 on register', priority: 'Medium', runner: 'Supertest', category: 'Boundary',
    run: async () => {
      const em = uniq('sym');
      const res = await request(app).post('/api/auth/register').send({ name: 'Sym User', email: em, password: 'P@$$w0rd!#%^&*()' });
      assert.equal(res.status, 201);
      return `Registered with complex symbols`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-040', module: AUTH, scenario: 'Forgot password omits user enumeration demoHelper',
    description: 'Existing email must not leak demo password or confirm account existence', preconditions: 'Demo user exists',
    steps: 'POST /api/auth/forgot-password with maya.gardener@plantpal.io', testData: 'maya.gardener@plantpal.io',
    expectedResult: 'HTTP 200 generic message with no demoHelper and no password leaked', priority: 'High', bugId: 'BUG-009', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).post('/api/auth/forgot-password').send({ email: 'maya.gardener@plantpal.io' });
      assert.equal(res.status, 200);
      assert.equal(res.body.demoHelper, undefined, `Leaked demoHelper: ${res.body.demoHelper}`);
      assert.ok(!JSON.stringify(res.body).includes('plantpal123'), 'Leaked demo password');
      return `Generic safe response without account enumeration`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-041', module: AUTH, scenario: 'Forgot password non-existent email identical message',
    description: 'Unknown email gets same generic message as existing email', preconditions: 'API running',
    steps: 'POST /api/auth/forgot-password with unknown email', testData: 'nobody@example.com',
    expectedResult: 'HTTP 200 matching message with success:true', priority: 'Medium', runner: 'Supertest', category: 'Security',
    run: async () => {
      const r1 = await request(app).post('/api/auth/forgot-password').send({ email: 'maya.gardener@plantpal.io' });
      const r2 = await request(app).post('/api/auth/forgot-password').send({ email: 'nobody@example.com' });
      assert.equal(r1.status, 200);
      assert.equal(r2.status, 200);
      assert.equal(r1.body.message, r2.body.message);
      return `Identical generic response for existing & unknown email`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-042', module: AUTH, scenario: 'Forgot password missing email returns 400',
    description: 'Reject blank forgot-password submission', preconditions: 'API running',
    steps: 'POST /api/auth/forgot-password with {}', testData: '{}',
    expectedResult: 'HTTP 400 Bad Request', priority: 'Medium', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/auth/forgot-password').send({});
      assert.equal(res.status, 400);
      return `HTTP 400`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-043', module: AUTH, scenario: 'firebase-sync rejects unverified email-only spoof',
    description: 'POST /api/auth/firebase-sync must reject requests without verified Firebase ID token', preconditions: 'Demo user exists',
    steps: 'POST /api/auth/firebase-sync with {email:"maya.gardener@plantpal.io"} and no idToken', testData: 'Spoofed email without idToken',
    expectedResult: 'HTTP 401 Unauthorized (account takeover prevented)', priority: 'Critical', bugId: 'BUG-003', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).post('/api/auth/firebase-sync').send({ email: 'maya.gardener@plantpal.io', name: 'Attacker' });
      assert.equal(res.status, 401, `Account takeover possible! Expected 401, got ${res.status}`);
      return `HTTP 401: ${res.body.error}`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-044', module: AUTH, scenario: 'firebase-sync rejects forged idToken',
    description: 'Reject fake/unsigned Firebase ID token', preconditions: 'API running',
    steps: 'POST /api/auth/firebase-sync with forged idToken', testData: 'idToken="forged.jwt.token"',
    expectedResult: 'HTTP 401 Unauthorized', priority: 'Critical', bugId: 'BUG-003', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).post('/api/auth/firebase-sync').send({ email: 'maya.gardener@plantpal.io', idToken: 'forged.jwt.token' });
      assert.equal(res.status, 401, `Expected 401 for forged idToken, got ${res.status}`);
      return `HTTP 401: rejected forged idToken`;
    },
  });

  await rec.exec({
    id: 'TC-AUTH-045', module: AUTH, scenario: 'firebase-sync rejects empty body (400/401)',
    description: 'Reject empty payload on firebase-sync', preconditions: 'API running',
    steps: 'POST /api/auth/firebase-sync with {}', testData: '{}',
    expectedResult: 'HTTP 400 or 401', priority: 'High', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/auth/firebase-sync').send({});
      assert.ok([400, 401].includes(res.status));
      return `HTTP ${res.status}`;
    },
  });

  // =========================================================================
  // 2. LOGIN AND LOGOUT (30 test cases: TC-LOG-001 .. 030)
  // =========================================================================
  const LOG = 'Login and Logout';

  const loginSchemaTests = [
    { n: 1, s: 'Valid loginSchema passes', d: { email: 'maya@plantpal.io', password: 'password123', rememberMe: true }, ok: true },
    { n: 2, s: 'loginSchema rejects empty email', d: { email: '', password: 'password123', rememberMe: false }, ok: false },
    { n: 3, s: 'loginSchema rejects invalid email', d: { email: 'notvalid', password: 'password123', rememberMe: false }, ok: false },
    { n: 4, s: 'loginSchema rejects empty password', d: { email: 'a@b.com', password: '', rememberMe: false }, ok: false },
    { n: 5, s: 'loginSchema rejects <6 char password', d: { email: 'a@b.com', password: '12345', rememberMe: true }, ok: false },
    { n: 6, s: 'loginSchema trims email spaces', d: { email: '  maya@plantpal.io  ', password: 'password123', rememberMe: false }, ok: true },
  ];
  for (const t of loginSchemaTests) {
    await rec.exec({
      id: `TC-LOG-${pad(t.n)}`, module: LOG, scenario: t.s, description: t.s,
      preconditions: 'loginSchema loaded', steps: 'Call loginSchema.safeParse()',
      testData: JSON.stringify(t.d), expectedResult: `success === ${t.ok}`,
      priority: 'High', runner: 'Vitest', category: t.ok ? 'Functional' : 'Negative',
      run: () => {
        const res = loginSchema.safeParse(t.d);
        assert.equal(res.success, t.ok);
        return `success=${res.success}`;
      },
    });
  }

  let demoToken = '';
  await rec.exec({
    id: 'TC-LOG-007', module: LOG, scenario: 'Login with valid demo credentials',
    description: 'Sign in as maya.gardener@plantpal.io', preconditions: 'Seeded demo user exists',
    steps: 'POST /api/auth/login with demo email & password', testData: 'maya.gardener@plantpal.io',
    expectedResult: 'HTTP 200 with user (no passwordHash) and JWT', priority: 'Critical', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post('/api/auth/login').send({ email: 'maya.gardener@plantpal.io', password: 'plantpal123' });
      assert.equal(res.status, 200);
      assert.ok(res.body.token);
      assert.equal(res.body.user.passwordHash, undefined);
      demoToken = res.body.token;
      return `HTTP 200, logged in as ${res.body.user.name}`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-008', module: LOG, scenario: 'Login with wrong password returns 401',
    description: 'Reject incorrect password', preconditions: 'User exists',
    steps: 'POST /api/auth/login with wrong password', testData: 'password="WrongPassword"',
    expectedResult: 'HTTP 401 Invalid email or password', priority: 'Critical', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/auth/login').send({ email: 'maya.gardener@plantpal.io', password: 'WrongPassword' });
      assert.equal(res.status, 401);
      return `HTTP 401: ${res.body.error}`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-009', module: LOG, scenario: 'Login with unknown email returns 401',
    description: 'Reject unregistered email', preconditions: 'Email not in store',
    steps: 'POST /api/auth/login with unknown email', testData: 'ghost@example.com',
    expectedResult: 'HTTP 401 generic error', priority: 'Critical', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/auth/login').send({ email: 'ghost@example.com', password: 'Password123' });
      assert.equal(res.status, 401);
      return `HTTP 401: ${res.body.error}`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-010', module: LOG, scenario: 'Login error message prevents enumeration',
    description: 'Wrong email and wrong password return identical error text', preconditions: 'Demo user exists',
    steps: 'Compare error message for unknown email vs wrong password', testData: '2 failed logins',
    expectedResult: 'Exact same error message string', priority: 'High', runner: 'Supertest', category: 'Security',
    run: async () => {
      const r1 = await request(app).post('/api/auth/login').send({ email: 'maya.gardener@plantpal.io', password: 'WrongPassword' });
      const r2 = await request(app).post('/api/auth/login').send({ email: 'ghost@example.com', password: 'WrongPassword' });
      assert.equal(r1.body.error, r2.body.error);
      return `Identical error: "${r1.body.error}"`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-011', module: LOG, scenario: 'Login case-insensitive email',
    description: 'Allow login with uppercase email', preconditions: 'Demo user exists',
    steps: 'POST /api/auth/login with uppercase email', testData: 'MAYA.GARDENER@PLANTPAL.IO',
    expectedResult: 'HTTP 200 with valid token', priority: 'Medium', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post('/api/auth/login').send({ email: 'MAYA.GARDENER@PLANTPAL.IO', password: 'plantpal123' });
      assert.equal(res.status, 200);
      return `HTTP 200 on uppercase email`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-012', module: LOG, scenario: 'Login trims leading/trailing email spaces',
    description: 'Handle padded email string on login', preconditions: 'Demo user exists',
    steps: 'POST /api/auth/login with spaced email', testData: '  maya.gardener@plantpal.io  ',
    expectedResult: 'HTTP 200', priority: 'Medium', runner: 'Supertest', category: 'Boundary',
    run: async () => {
      const res = await request(app).post('/api/auth/login').send({ email: '  maya.gardener@plantpal.io  ', password: 'plantpal123' });
      assert.equal(res.status, 200);
      return `HTTP 200 on trimmed email`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-013', module: LOG, scenario: 'Login password is case-sensitive',
    description: 'Reject wrong-case password', preconditions: 'Demo user exists',
    steps: 'POST /api/auth/login with PLANTPAL123', testData: 'PLANTPAL123',
    expectedResult: 'HTTP 401', priority: 'High', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).post('/api/auth/login').send({ email: 'maya.gardener@plantpal.io', password: 'PLANTPAL123' });
      assert.equal(res.status, 401);
      return `HTTP 401 (case-sensitive password enforced)`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-014', module: LOG, scenario: 'Login rememberMe=true issues 30d token',
    description: 'Token lifetime is ~30 days when rememberMe=true', preconditions: 'Demo user exists',
    steps: 'POST /api/auth/login with rememberMe=true and inspect JWT exp-iat', testData: 'rememberMe:true',
    expectedResult: 'exp - iat equals 30 days (2592000s)', priority: 'Medium', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post('/api/auth/login').send({ email: 'maya.gardener@plantpal.io', password: 'plantpal123', rememberMe: true });
      const d = jwt.verify(res.body.token, ctx.jwtSecret) as any;
      assert.equal(d.exp - d.iat, 30 * 86400);
      return `Token lifetime: ${(d.exp - d.iat) / 86400} days`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-015', module: LOG, scenario: 'Login rememberMe=false issues 7d token',
    description: 'Token lifetime is 7 days when rememberMe=false', preconditions: 'Demo user exists',
    steps: 'POST /api/auth/login with rememberMe=false and inspect JWT exp-iat', testData: 'rememberMe:false',
    expectedResult: 'exp - iat equals 7 days (604800s)', priority: 'Medium', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post('/api/auth/login').send({ email: 'maya.gardener@plantpal.io', password: 'plantpal123', rememberMe: false });
      const d = jwt.verify(res.body.token, ctx.jwtSecret) as any;
      assert.equal(d.exp - d.iat, 7 * 86400);
      return `Token lifetime: ${(d.exp - d.iat) / 86400} days`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-016', module: LOG, scenario: 'Login missing email returns 400',
    description: 'Reject missing email', preconditions: 'API running',
    steps: 'POST /api/auth/login without email', testData: '{password:"123456"}',
    expectedResult: 'HTTP 400', priority: 'High', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/auth/login').send({ password: '123456' });
      assert.equal(res.status, 400);
      return `HTTP 400`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-017', module: LOG, scenario: 'Login missing password returns 400',
    description: 'Reject missing password', preconditions: 'API running',
    steps: 'POST /api/auth/login without password', testData: '{email:"a@b.com"}',
    expectedResult: 'HTTP 400', priority: 'High', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/auth/login').send({ email: 'a@b.com' });
      assert.equal(res.status, 400);
      return `HTTP 400`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-018', module: LOG, scenario: 'Login non-string password rejected cleanly',
    description: 'Reject object/number password without 500 error', preconditions: 'API running',
    steps: 'POST /api/auth/login with password: { $ne: "" }', testData: 'NoSQL injection object',
    expectedResult: 'HTTP 400 or 401 (no crash)', priority: 'Critical', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).post('/api/auth/login').send({ email: 'maya.gardener@plantpal.io', password: { $ne: '' } });
      assert.ok([400, 401].includes(res.status), `Got ${res.status}`);
      return `HTTP ${res.status} (injection blocked)`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-019', module: LOG, scenario: 'GET /api/auth/me returns user for valid Bearer token',
    description: 'Validate session persistence endpoint', preconditions: 'Valid JWT from login',
    steps: 'GET /api/auth/me with Authorization header', testData: 'Bearer <valid>',
    expectedResult: 'HTTP 200 with user object matching token', priority: 'Critical', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${demoToken}`);
      assert.equal(res.status, 200);
      assert.equal(res.body.user?.email, 'maya.gardener@plantpal.io');
      return `Returned authenticated user: ${res.body.user.email}`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-020', module: LOG, scenario: 'GET /api/auth/me returns null without token',
    description: 'Unauthenticated /me call returns { user: null }', preconditions: 'No token header',
    steps: 'GET /api/auth/me without Authorization header', testData: 'No header',
    expectedResult: 'HTTP 200 with user === null', priority: 'High', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).get('/api/auth/me');
      assert.equal(res.status, 200);
      assert.equal(res.body.user, null);
      return `Returned user=null`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-021', module: LOG, scenario: 'GET /api/auth/me returns null for tampered token',
    description: 'Reject modified JWT signature', preconditions: 'Tampered JWT',
    steps: 'GET /api/auth/me with modified last char of JWT', testData: 'Tampered Bearer JWT',
    expectedResult: 'user === null', priority: 'Critical', runner: 'Supertest', category: 'Security',
    run: async () => {
      const tampered = demoToken.slice(0, -1) + (demoToken.endsWith('a') ? 'b' : 'a');
      const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${tampered}`);
      assert.equal(res.body.user, null);
      return `Rejected tampered JWT (user=null)`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-022', module: LOG, scenario: 'GET /api/auth/me returns null for expired token',
    description: 'Reject expired JWT', preconditions: 'JWT signed with exp in past',
    steps: 'GET /api/auth/me with expired token', testData: 'exp: -10s',
    expectedResult: 'user === null', priority: 'High', runner: 'Supertest', category: 'Security',
    run: async () => {
      const expToken = jwt.sign({ id: 'usr_gardener_01', email: 'maya.gardener@plantpal.io' }, ctx.jwtSecret, { expiresIn: -10 });
      const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${expToken}`);
      assert.equal(res.body.user, null);
      return `Rejected expired JWT`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-023', module: LOG, scenario: 'GET /api/auth/me returns null for wrong secret',
    description: 'Reject JWT signed with attacker secret', preconditions: 'Token signed with wrong secret',
    steps: 'GET /api/auth/me with forged secret token', testData: 'secret="wrong"',
    expectedResult: 'user === null', priority: 'Critical', runner: 'Supertest', category: 'Security',
    run: async () => {
      const forged = jwt.sign({ id: 'usr_gardener_01', email: 'maya.gardener@plantpal.io' }, 'wrong_secret');
      const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${forged}`);
      assert.equal(res.body.user, null);
      return `Rejected wrong-secret JWT`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-024', module: LOG, scenario: 'GET /api/auth/me rejects Basic auth scheme',
    description: 'Only Bearer scheme accepted', preconditions: 'Basic auth header',
    steps: 'GET /api/auth/me with Authorization: Basic abc', testData: 'Basic abc',
    expectedResult: 'user === null', priority: 'Medium', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).get('/api/auth/me').set('Authorization', 'Basic YWJjOmRlZg==');
      assert.equal(res.body.user, null);
      return `Ignored Basic auth header`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-025', module: LOG, scenario: 'Login with newly registered user succeeds',
    description: 'End-to-end register then login flow', preconditions: 'User registered in TC-AUTH-017',
    steps: 'POST /api/auth/login with registered user credentials', testData: mainEmail,
    expectedResult: 'HTTP 200 with matching user id', priority: 'Critical', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const u = registeredUsers[0];
      const res = await request(app).post('/api/auth/login').send({ email: u.email, password: u.password });
      assert.equal(res.status, 200);
      assert.equal(res.body.user.id, u.id);
      return `Login matched user id=${u.id}`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-026', module: LOG, scenario: 'Logout clears session and blocks protected API',
    description: 'After client drops token, API must reject unauthenticated access', preconditions: 'User logged out (no Authorization header)',
    steps: 'GET /api/plants without Bearer token', testData: 'No Authorization header',
    expectedResult: 'HTTP 401 Unauthorized (must not fall back to demo user)', priority: 'Critical', bugId: 'BUG-002', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).get('/api/plants');
      assert.equal(res.status, 401, `Auth bypass! Expected 401, got ${res.status} with ${res.body.plants?.length || 0} plants leaked`);
      return `HTTP 401 after logout`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-027', module: LOG, scenario: 'SQL injection payload in login email rejected',
    description: 'Attempt SQLi string in email', preconditions: 'API running',
    steps: 'POST /api/auth/login with SQLi email', testData: "' OR 1=1 --",
    expectedResult: 'HTTP 400 or 401', priority: 'Critical', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).post('/api/auth/login').send({ email: "' OR 1=1 --", password: 'password' });
      assert.ok([400, 401].includes(res.status));
      return `HTTP ${res.status} (SQLi neutralized)`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-028', module: LOG, scenario: 'Deleted user token rejected on /api/auth/me',
    description: 'Valid JWT for non-existent user id returns null', preconditions: 'Non-existent uid',
    steps: 'GET /api/auth/me with JWT for usr_deleted_999', testData: 'usr_deleted_999',
    expectedResult: 'user === null', priority: 'High', runner: 'Supertest', category: 'Security',
    run: async () => {
      const tok = jwt.sign({ id: 'usr_deleted_999', email: 'gone@example.com' }, ctx.jwtSecret);
      const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${tok}`);
      assert.equal(res.body.user, null);
      return `Returned user=null for deleted user`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-029', module: LOG, scenario: 'Multiple sequential logins issue valid tokens',
    description: 'Logging in twice does not break either token', preconditions: 'Demo user exists',
    steps: 'Login twice and call /api/auth/me with both tokens', testData: '2 parallel sessions',
    expectedResult: 'Both tokens succeed with HTTP 200', priority: 'Medium', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const l1 = await request(app).post('/api/auth/login').send({ email: 'maya.gardener@plantpal.io', password: 'plantpal123' });
      const l2 = await request(app).post('/api/auth/login').send({ email: 'maya.gardener@plantpal.io', password: 'plantpal123' });
      const m1 = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${l1.body.token}`);
      const m2 = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${l2.body.token}`);
      assert.ok(m1.body.user && m2.body.user);
      return `Both concurrent session tokens valid`;
    },
  });

  await rec.exec({
    id: 'TC-LOG-030', module: LOG, scenario: 'Empty JSON body on login returns 400',
    description: 'Reject empty login payload', preconditions: 'API running',
    steps: 'POST /api/auth/login with {}', testData: '{}',
    expectedResult: 'HTTP 400', priority: 'Medium', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/auth/login').send({});
      assert.equal(res.status, 400);
      return `HTTP 400`;
    },
  });

  // =========================================================================
  // 3. USER PROFILE MANAGEMENT (25 test cases: TC-PROF-001 .. 025)
  // =========================================================================
  const PROF = 'User Profile Management';
  const profUser = await request(app).post('/api/auth/register').send({
    name: 'Profile Tester', email: uniq('prof'), password: 'Password123', gardenType: 'Balcony',
  });
  const profToken = profUser.body.token;
  const profId = profUser.body.user.id;

  const profUpdates = [
    { n: 1, s: 'Update display name', body: { name: 'Profile Renamed' }, check: (u: any) => assert.equal(u.name, 'Profile Renamed'), p: 'Critical' as const },
    { n: 2, s: 'Update gardenType', body: { gardenType: 'Greenhouse & Raised Beds' }, check: (u: any) => assert.equal(u.gardenType, 'Greenhouse & Raised Beds'), p: 'High' as const },
    { n: 3, s: 'Update experienceLevel to experienced', body: { experienceLevel: 'experienced' }, check: (u: any) => assert.equal(u.experienceLevel, 'experienced'), p: 'High' as const },
    { n: 4, s: 'Update experienceLevel to beginner', body: { experienceLevel: 'beginner' }, check: (u: any) => assert.equal(u.experienceLevel, 'beginner'), p: 'Medium' as const },
    { n: 5, s: 'Update measurementUnit preference to imperial', body: { preferences: { measurementUnit: 'imperial', emailReminders: true, browserNotifications: false } }, check: (u: any) => assert.equal(u.preferences.measurementUnit, 'imperial'), p: 'Medium' as const },
    { n: 6, s: 'Update notification preferences', body: { preferences: { measurementUnit: 'metric', emailReminders: false, browserNotifications: true } }, check: (u: any) => assert.equal(u.preferences.emailReminders, false), p: 'Medium' as const },
    { n: 7, s: 'Update avatar HTTPS URL', body: { avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100' }, check: (u: any) => assert.ok(u.avatar.startsWith('https://')), p: 'Low' as const },
    { n: 8, s: 'Unicode display name persisted', body: { name: 'Sora Takahashi 🌿' }, check: (u: any) => assert.equal(u.name, 'Sora Takahashi 🌿'), p: 'Low' as const },
    { n: 9, s: 'Trimmed display name on update', body: { name: '  Clean Name  ' }, check: (u: any) => assert.equal(u.name, 'Clean Name'), p: 'Medium' as const, bugId: 'BUG-004' },
  ];

  for (const t of profUpdates) {
    await rec.exec({
      id: `TC-PROF-${pad(t.n)}`, module: PROF, scenario: t.s, description: t.s,
      preconditions: 'Authenticated user', steps: 'PUT /api/auth/update with payload',
      testData: JSON.stringify(t.body), expectedResult: 'HTTP 200 with updated safe user object',
      priority: t.p, bugId: t.bugId, runner: 'Supertest', category: 'Functional',
      run: async () => {
        const res = await request(app).put('/api/auth/update').set('Authorization', `Bearer ${profToken}`).send(t.body);
        assert.equal(res.status, 200);
        assert.equal(res.body.user.passwordHash, undefined);
        t.check(res.body.user);
        return `Updated successfully`;
      },
    });
  }

  // Security / Mass assignment / Validation (010-020)
  const massAssignTests = [
    { n: 10, s: 'Cannot overwrite user id via profile update', body: { id: 'usr_gardener_01' }, field: 'id', expected: profId },
    { n: 11, s: 'Cannot spoof XP via profile update', body: { xp: 999999 }, field: 'xp', notEqual: 999999 },
    { n: 12, s: 'Cannot spoof level via profile update', body: { level: 99 }, field: 'level', notEqual: 99 },
    { n: 13, s: 'Cannot spoof badges via profile update', body: { badges: [{ id: 'fake', isUnlocked: true }] }, field: 'badges', custom: (u: any) => assert.ok(!u.badges?.some((b: any) => b.id === 'fake')) },
    { n: 14, s: 'Cannot spoof streakDays via profile update', body: { streakDays: 999 }, field: 'streakDays', notEqual: 999 },
    { n: 15, s: 'Cannot overwrite passwordHash via profile update', body: { passwordHash: 'hacked' }, custom: () => assert.ok(store.findUserByEmail(profUser.body.user.email)?.passwordHash.startsWith('$2')) },
    { n: 16, s: 'Cannot hijack another email via profile update', body: { email: 'maya.gardener@plantpal.io' }, custom: (u: any) => assert.notEqual(u.email, 'maya.gardener@plantpal.io') },
  ];
  for (const t of massAssignTests) {
    await rec.exec({
      id: `TC-PROF-${pad(t.n)}`, module: PROF, scenario: t.s, description: 'Prevent mass-assignment on PUT /api/auth/update',
      preconditions: 'Authenticated user', steps: 'Send PUT /api/auth/update with protected field',
      testData: JSON.stringify(t.body), expectedResult: 'Protected field remains unchanged',
      priority: 'Critical', bugId: t.n >= 11 ? 'BUG-004' : undefined, runner: 'Supertest', category: 'Security',
      run: async () => {
        const res = await request(app).put('/api/auth/update').set('Authorization', `Bearer ${profToken}`).send(t.body);
        assert.ok([200, 400].includes(res.status));
        if (res.status === 200) {
          if (t.expected !== undefined) assert.equal(res.body.user[t.field!], t.expected);
          if (t.notEqual !== undefined) assert.notEqual(res.body.user[t.field!], t.notEqual, `Mass-assignment allowed! ${t.field}=${res.body.user[t.field!]}`);
          if (t.custom) t.custom(res.body.user);
        }
        return `Protected field safe (status ${res.status})`;
      },
    });
  }

  await rec.exec({
    id: 'TC-PROF-017', module: PROF, scenario: 'Unauthenticated profile update rejected (401)',
    description: 'Block PUT /api/auth/update without JWT', preconditions: 'No token',
    steps: 'PUT /api/auth/update with no Authorization header', testData: '{name:"Hacker"}',
    expectedResult: 'HTTP 401 Unauthorized', priority: 'Critical', bugId: 'BUG-002', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).put('/api/auth/update').send({ name: 'Hacker' });
      assert.equal(res.status, 401, `Expected 401, got ${res.status}`);
      return `HTTP 401 Unauthorized`;
    },
  });

  await rec.exec({
    id: 'TC-PROF-018', module: PROF, scenario: 'Empty display name rejected on profile update',
    description: 'Reject blank name update', preconditions: 'Authenticated user',
    steps: 'PUT /api/auth/update with name=""', testData: '{name:""}',
    expectedResult: 'HTTP 400 Bad Request', priority: 'Medium', bugId: 'BUG-004', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).put('/api/auth/update').set('Authorization', `Bearer ${profToken}`).send({ name: '' });
      assert.equal(res.status, 400, `Expected 400, got ${res.status}`);
      return `HTTP 400`;
    },
  });

  await rec.exec({
    id: 'TC-PROF-019', module: PROF, scenario: 'Invalid experienceLevel rejected on update',
    description: 'Reject unsupported enum value', preconditions: 'Authenticated user',
    steps: 'PUT /api/auth/update with experienceLevel="godmode"', testData: '{experienceLevel:"godmode"}',
    expectedResult: 'HTTP 400 Bad Request', priority: 'Medium', bugId: 'BUG-004', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).put('/api/auth/update').set('Authorization', `Bearer ${profToken}`).send({ experienceLevel: 'godmode' });
      assert.equal(res.status, 400, `Expected 400, got ${res.status}`);
      return `HTTP 400`;
    },
  });

  await rec.exec({
    id: 'TC-PROF-020', module: PROF, scenario: 'JavaScript URL rejected for avatar',
    description: 'Prevent javascript: URI XSS in avatar field', preconditions: 'Authenticated user',
    steps: 'PUT /api/auth/update with avatar="javascript:alert(1)"', testData: 'javascript:alert(1)',
    expectedResult: 'HTTP 400 Bad Request', priority: 'High', bugId: 'BUG-004', runner: 'Supertest', category: 'Security',
    run: async () => {
      const res = await request(app).put('/api/auth/update').set('Authorization', `Bearer ${profToken}`).send({ avatar: 'javascript:alert(1)' });
      assert.equal(res.status, 400, `Expected 400, got ${res.status}`);
      return `Blocked javascript: avatar URL`;
    },
  });

  // Streak & XP persistence tests (021-025)
  await rec.exec({
    id: 'TC-PROF-021', module: PROF, scenario: 'Daily streak check-in awards +20 XP',
    description: 'First daily check-in returns xpGained=20 and streakDays>=1', preconditions: 'Fresh user has not checked in today',
    steps: 'POST /api/auth/streak-checkin', testData: 'Bearer profToken',
    expectedResult: 'HTTP 200 with xpGained=20 and updated user xp', priority: 'High', bugId: 'BUG-005', runner: 'Supertest', category: 'Functional',
    run: async () => {
      const res = await request(app).post('/api/auth/streak-checkin').set('Authorization', `Bearer ${profToken}`);
      assert.equal(res.status, 200);
      assert.equal(res.body.xpGained, 20);
      assert.ok(res.body.user.xp >= 20);
      return `Awarded 20 XP, streakDays=${res.body.streakDays}`;
    },
  });

  await rec.exec({
    id: 'TC-PROF-022', module: PROF, scenario: 'Streak XP actually persists in DataStore',
    description: 'Re-fetch /api/auth/me and confirm XP persisted', preconditions: 'Checked in via TC-PROF-021',
    steps: 'GET /api/auth/me and compare user.xp', testData: 'Bearer profToken',
    expectedResult: 'user.xp >= 20 persisted (not lost on shallow copy)', priority: 'Critical', bugId: 'BUG-005', runner: 'Supertest', category: 'Integration',
    run: async () => {
      const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${profToken}`);
      assert.ok((me.body.user.xp || 0) >= 20, `XP did not persist! Got xp=${me.body.user.xp}`);
      return `Persisted XP=${me.body.user.xp}`;
    },
  });

  await rec.exec({
    id: 'TC-PROF-023', module: PROF, scenario: 'Duplicate daily streak check-in blocked (400)',
    description: 'Prevent claiming bonus twice on same day', preconditions: 'Already checked in today',
    steps: 'POST /api/auth/streak-checkin second time', testData: 'Same day repeat',
    expectedResult: 'HTTP 400 Already claimed', priority: 'High', runner: 'Supertest', category: 'Negative',
    run: async () => {
      const res = await request(app).post('/api/auth/streak-checkin').set('Authorization', `Bearer ${profToken}`);
      assert.equal(res.status, 400);
      return `HTTP 400: ${res.body.error}`;
    },
  });

  await rec.exec({
    id: 'TC-PROF-024', module: PROF, scenario: 'Badge unlocking persists via awardXpAndCheckBadges',
    description: 'First Seed badge unlocks & persists for user with >=1 plant', preconditions: 'User has starter plant',
    steps: 'Inspect store.awardXpAndCheckBadges then reload store.findUserById', testData: 'xpGain=150',
    expectedResult: 'badge_first_seed isUnlocked===true and level increments', priority: 'High', bugId: 'BUG-005', runner: 'Vitest', category: 'Integration',
    run: () => {
      const res = store.awardXpAndCheckBadges(profId, 150);
      const reloaded = store.findUserById(profId);
      assert.ok(reloaded?.badges?.find((b) => b.id === 'badge_first_seed')?.isUnlocked, 'First Seed badge did not persist');
      assert.ok((reloaded?.level || 0) >= 2, `Level did not persist! level=${reloaded?.level}`);
      return `Persisted level=${reloaded?.level}, xp=${reloaded?.xp}, newBadges=${res.newBadges.length}`;
    },
  });

  await rec.exec({
    id: 'TC-PROF-025', module: PROF, scenario: 'Profile updates persist across /api/auth/me fetch',
    description: 'Confirm latest profile edits visible from /api/auth/me', preconditions: 'Profile updated',
    steps: 'PUT /api/auth/update then GET /api/auth/me', testData: 'gardenType="Rooftop Herb Deck"',
    expectedResult: 'GET /api/auth/me returns updated gardenType', priority: 'High', runner: 'Supertest', category: 'Integration',
    run: async () => {
      await request(app).put('/api/auth/update').set('Authorization', `Bearer ${profToken}`).send({ gardenType: 'Rooftop Herb Deck' });
      const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${profToken}`);
      assert.equal(me.body.user.gardenType, 'Rooftop Herb Deck');
      return `Confirmed persistence: ${me.body.user.gardenType}`;
    },
  });
}
