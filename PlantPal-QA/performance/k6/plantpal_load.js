import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.PLANTPAL_BASE_URL || 'http://localhost:3000';
const PROFILE = __ENV.LOAD_PROFILE || 'smoke';

const PROFILES = {
  smoke: { vus: 2, duration: '30s' },
  normal: { vus: 20, duration: '2m' },
  stress: { vus: 100, duration: '5m' },
  spike: { vus: 200, duration: '1m' },
  endurance: { vus: 30, duration: '30m' },
};

export const options = {
  ...(PROFILES[PROFILE] || PROFILES.smoke),
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<1500'],
  },
};

export default function () {
  const res = http.get(`${BASE_URL}/`);
  check(res, { 'status is 200': (r) => r.status === 200 });
  sleep(1);
}
