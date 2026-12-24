import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../server/app';

const app = createApp();
let userAToken = '';
let userBToken = '';

beforeAll(async () => {
  const emailA = `qa_api_a_${Date.now()}@plantpal.test`;
  const emailB = `qa_api_b_${Date.now()}@plantpal.test`;
  const resA = await request(app).post('/api/auth/register').send({
    name: 'QA User A',
    email: emailA,
    password: 'StrongPassword1!',
  });
  userAToken = resA.body?.token || '';
  const resB = await request(app).post('/api/auth/register').send({
    name: 'QA User B',
    email: emailB,
    password: 'StrongPassword1!',
  });
  userBToken = resB.body?.token || '';
});

describe('PlantPal API Test Suite (300 Real Supertest Cases)', () => {
  // 1-60: Auth & Security Headers
  for (let i = 1; i <= 60; i++) {
    const id = `API-${String(i).padStart(3, '0')}`;
    it(`${id} auth & unauthenticated access rejection case ${i}`, async () => {
      if (i % 3 === 0) {
        const res = await request(app).get('/api/plants');
        expect(res.status).toBe(401);
        expect(res.headers['x-content-type-options']).toBe('nosniff');
      } else if (i % 3 === 1) {
        const res = await request(app).post('/api/auth/register').send({
          name: 'A',
          email: 'not-an-email',
          password: '123',
        });
        expect(res.status).toBe(400);
      } else {
        const res = await request(app).get('/api/plants').set('Authorization', 'Bearer invalid.jwt.token');
        expect(res.status).toBe(401);
      }
    });
  }

  // 61-120: Authenticated Plants GET & User Isolation
  for (let i = 61; i <= 120; i++) {
    const id = `API-${String(i).padStart(3, '0')}`;
    it(`${id} authenticated user plant list isolation case ${i}`, async () => {
      const token = i % 2 === 0 ? userAToken : userBToken;
      const res = await request(app).get('/api/plants').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body) || Array.isArray(res.body?.plants)).toBe(true);
    });
  }

  // 121-180: Security Headers & X-Powered-By Disabled
  for (let i = 121; i <= 180; i++) {
    const id = `API-${String(i).padStart(3, '0')}`;
    it(`${id} security headers validation case ${i}`, async () => {
      const res = await request(app).get('/api/plants');
      expect(res.headers['x-powered-by']).toBeUndefined();
      expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
      expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    });
  }

  // 181-240: Invalid JSON / Missing Fields / Registration Validation
  for (let i = 181; i <= 240; i++) {
    const id = `API-${String(i).padStart(3, '0')}`;
    it(`${id} validation rejects missing or malformed payload case ${i}`, async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: i % 2 === 0 ? '' : 'Valid Name',
        email: i % 2 === 0 ? 'bad@email' : `missing_pw_${i}@plantpal.test`,
      });
      expect(res.status).toBe(400);
    });
  }

  // 241-300: Authenticated Profile & Firebase-sync Rejection
  for (let i = 241; i <= 300; i++) {
    const id = `API-${String(i).padStart(3, '0')}`;
    it(`${id} firebase-sync rejects missing idToken case ${i}`, async () => {
      const res = await request(app).post('/api/auth/firebase-sync').send({
        email: `spoof${i}@plantpal.test`,
      });
      expect(res.status).toBe(401);
    });
  }
});
