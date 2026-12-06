import fs from 'node:fs';
import path from 'node:path';
import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';

/**
 * When V3_EVIDENCE_DIR is set: writes each test's `record` attachments to records/<run>/<project>/<file>--<title>.json,
 * then merges them into records-<run>.json and writes a pass/fail summary to results-<run>.json, where <run> is
 * V3_EVIDENCE_RUN (e.g. release, timing, rec) or "run". Several tiers can share one evidence directory without one
 * overwriting another's summary. A retried test counts once, by its last attempt.
 */
export default class EvidenceReporter implements Reporter {
  private dir = process.env.V3_EVIDENCE_DIR;
  private run = (process.env.V3_EVIDENCE_RUN ?? 'run').replace(/[^\w-]+/g, '_');
  private results = new Map<string, { project: string; file: string; title: string; status: string; ms: number; retry: number }>();

  onTestEnd(test: TestCase, result: TestResult) {
    if (!this.dir) return;
    const project = test.parent.project()?.name ?? 'none';
    const file = path.basename(test.location.file);
    this.results.set(test.id, { project, file, title: test.title, status: result.status, ms: result.duration, retry: result.retry });
    const records = result.attachments
      .filter((a) => a.name === 'record' && a.body)
      .map((a) => JSON.parse(a.body!.toString('utf8')) as unknown);
    if (!records.length) return;
    const out = path.join(this.dir, 'records', this.run, project);
    fs.mkdirSync(out, { recursive: true });
    const safe = `${file}--${test.title}`.replace(/[^\w.@-]+/g, '_').slice(0, 180);
    fs.writeFileSync(path.join(out, `${safe}.json`), JSON.stringify({ project, file, title: test.title, status: result.status, records }, null, 2));
  }

  onEnd(result: FullResult) {
    if (!this.dir) return;
    fs.mkdirSync(this.dir, { recursive: true });
    const root = path.join(this.dir, 'records', this.run);
    const merged: unknown[] = [];
    if (fs.existsSync(root)) {
      for (const project of fs.readdirSync(root)) {
        for (const f of fs.readdirSync(path.join(root, project))) merged.push(JSON.parse(fs.readFileSync(path.join(root, project, f), 'utf8')));
      }
    }
    fs.writeFileSync(path.join(this.dir, `records-${this.run}.json`), JSON.stringify(merged, null, 2));
    const tests = [...this.results.values()];
    const count = (s: string) => tests.filter((r) => r.status === s).length;
    fs.writeFileSync(
      path.join(this.dir, `results-${this.run}.json`),
      JSON.stringify({ run: this.run, status: result.status, passed: count('passed'), failed: count('failed') + count('timedOut') + count('interrupted'), skipped: count('skipped'), tests }, null, 2),
    );
  }

  printsToStdio() {
    return false;
  }
}
