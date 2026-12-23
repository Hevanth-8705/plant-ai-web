import fs from 'fs';
import path from 'path';
import { TestCaseRecord, TestPriority, TestStatus } from './types.ts';

export interface TestCaseSpec {
  id: string;
  module: string;
  scenario: string;
  description: string;
  preconditions: string;
  steps: string;
  testData: string;
  expectedResult: string;
  priority: TestPriority;
  bugId?: string;
  remarks?: string;
  runner: 'Vitest' | 'Supertest' | 'Playwright' | 'Static/Rules';
  category?: TestCaseRecord['category'];
  run: () => Promise<string | void> | string | void;
}

export class SuiteRecorder {
  public results: TestCaseRecord[] = [];
  private seenIds = new Set<string>();

  public async exec(spec: TestCaseSpec): Promise<TestCaseRecord> {
    if (this.seenIds.has(spec.id)) {
      throw new Error(`Duplicate Test Case ID detected: ${spec.id}`);
    }
    this.seenIds.add(spec.id);

    const start = performance.now();
    const executionDate = new Date().toISOString();
    let status: TestStatus = 'PASS';
    let actualResult = spec.expectedResult;
    let errorDetails = '';

    try {
      const outcome = await spec.run();
      if (typeof outcome === 'string' && outcome.trim()) {
        actualResult = outcome.trim();
      }
      status = 'PASS';
    } catch (err: any) {
      if (err && err.__blocked) {
        status = 'BLOCKED';
        actualResult = err.message || 'Blocked by environment constraint';
        errorDetails = err.details || err.message || '';
      } else {
        status = 'FAIL';
        const msg = err?.message || String(err);
        actualResult = `FAILED: ${msg}`;
        errorDetails = (err?.stack || msg).slice(0, 600);
      }
    }

    const durationMs = Math.round((performance.now() - start) * 100) / 100;

    const record: TestCaseRecord = {
      id: spec.id,
      module: spec.module,
      scenario: spec.scenario,
      description: spec.description,
      preconditions: spec.preconditions,
      steps: spec.steps,
      testData: spec.testData,
      expectedResult: spec.expectedResult,
      actualResult,
      status,
      priority: spec.priority,
      bugId: spec.bugId || '',
      remarks: spec.remarks || '',
      executionDate,
      durationMs,
      errorDetails,
      runner: spec.runner,
      category: spec.category || 'Functional',
    };

    this.results.push(record);
    return record;
  }

  public blockedError(reason: string, details = ''): Error {
    const err: any = new Error(reason);
    err.__blocked = true;
    err.details = details;
    return err;
  }

  public save(filePath: string) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify({
      generatedAt: new Date().toISOString(),
      total: this.results.length,
      passed: this.results.filter((r) => r.status === 'PASS').length,
      failed: this.results.filter((r) => r.status === 'FAIL').length,
      blocked: this.results.filter((r) => r.status === 'BLOCKED').length,
      notRun: this.results.filter((r) => r.status === 'NOT RUN').length,
      results: this.results,
    }, null, 2), 'utf-8');
  }
}
