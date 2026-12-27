import { runVerificationSuite } from '../testing/verificationSuite';

const report = runVerificationSuite();

for (const r of report.results) {
  if (r.passed) {
    console.log(`PASS  [${r.category}] ${r.name} (${r.durationMs.toFixed(2)} ms)`);
    console.log(`      ${r.detail}`);
  } else {
    console.error(`FAIL  [${r.category}] ${r.name} (${r.durationMs.toFixed(2)} ms)`);
    console.error(`      ${r.error}`);
  }
}

console.log(
  `\nSummary: ${report.passed}/${report.total} passed in ${report.totalDurationMs.toFixed(2)} ms`
);

if (report.failed > 0) {
  process.exitCode = 1;
}
