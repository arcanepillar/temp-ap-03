import 'dotenv/config';

import { getCanvasLiveReadinessReport } from '../lib/live-readiness';

/**
 * Prints the non-secret BigCommerce readiness report for local live smoke setup.
 * This intentionally reports only check keys and pass/fail state so secrets from
 * `.env` never appear in terminal logs or CI output.
 */
function main() {
  const report = getCanvasLiveReadinessReport();

  console.log(`mode=${report.mode}`);
  console.log(`readyForBigCommerceSmoke=${report.readyForBigCommerceSmoke}`);

  for (const check of report.checks) {
    console.log(`${check.ok ? 'ok' : 'fail'} ${check.key}`);
  }

  if (!report.readyForBigCommerceSmoke) {
    process.exitCode = 1;
  }
}

main();
