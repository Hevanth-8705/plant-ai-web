export type TestStatus = 'PASS' | 'FAIL' | 'BLOCKED' | 'NOT RUN';
export type TestPriority = 'Critical' | 'High' | 'Medium' | 'Low';

export interface TestCaseRecord {
  id: string;
  module: string;
  scenario: string;
  description: string;
  preconditions: string;
  steps: string;
  testData: string;
  expectedResult: string;
  actualResult: string;
  status: TestStatus;
  priority: TestPriority;
  bugId: string;
  remarks: string;
  executionDate: string;
  durationMs: number;
  errorDetails: string;
  runner: 'Vitest' | 'Supertest' | 'Playwright' | 'Static/Rules';
  category?: 'Functional' | 'Security' | 'Performance' | 'UI/UX' | 'Boundary' | 'Negative' | 'Integration' | 'Regression';
}

export interface ModuleQuota {
  module: string;
  prefix: string;
  count: number;
}

export const MODULE_QUOTAS: ModuleQuota[] = [
  { module: 'Authentication and Registration', prefix: 'TC-AUTH', count: 45 },
  { module: 'Login and Logout', prefix: 'TC-LOG', count: 30 },
  { module: 'User Profile Management', prefix: 'TC-PROF', count: 25 },
  { module: 'AI Plant Image Scanning', prefix: 'TC-SCAN', count: 60 },
  { module: 'Plant Identification', prefix: 'TC-ID', count: 35 },
  { module: 'Plant Disease Detection', prefix: 'TC-DIS', count: 35 },
  { module: 'Watering Reminders', prefix: 'TC-WAT', count: 30 },
  { module: 'Fertilizer Reminders', prefix: 'TC-FERT', count: 25 },
  { module: 'Harvest Reminders', prefix: 'TC-HARV', count: 20 },
  { module: 'Plant Growth Tracker', prefix: 'TC-GROW', count: 30 },
  { module: 'Sunlight Checker', prefix: 'TC-SUN', count: 20 },
  { module: 'Plant Diary', prefix: 'TC-DIAR', count: 25 },
  { module: 'Dashboard and Navigation', prefix: 'TC-DASH', count: 25 },
  { module: 'Firebase and Database', prefix: 'TC-DB', count: 30 },
  { module: 'API and Backend', prefix: 'TC-API', count: 20 },
  { module: 'UI/UX and Responsive Design', prefix: 'TC-UI', count: 20 },
  { module: 'Security and Authorization', prefix: 'TC-SEC', count: 15 },
  { module: 'Performance and Error Handling', prefix: 'TC-PERF', count: 10 },
];

export const TOTAL_EXPECTED_CASES = MODULE_QUOTAS.reduce((acc, m) => acc + m.count, 0); // 500
