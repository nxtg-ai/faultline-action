// guard-table.mjs <report.json>: print the readable table from the saved guard report.
// Exit 0 when the report was read, 1 when it is not a guard report (its text is then printed as it is).
import { readFileSync } from 'node:fs';

// The CLI's words since 0.13.0, and the three it used before (VERIFIED, REFUTED, UNSUPPORTED).
const MARK = { SUPPORTED: '[OK]', CONTRADICTED: '[!!]', UNVERIFIED: '[??]', VERIFIED: '[OK]', REFUTED: '[!!]', UNSUPPORTED: '[??]', MIXED: '[~~]', UNCHECKED: '[--]' };
const WHY = {
  provider_error: 'the provider errored',
  provider_out_of_credits: 'the provider account is out of credits; re-running will not help until it has credits',
  provider_unparseable: "the provider's reply could not be read",
  output_truncated: "the provider's reply was cut off at its output limit",
};
// The text comes from whoever opened the pull request: keep it on one line, so
// no line of it can start with a "::" workflow command, and break up "##[", which
// the runner reads as a command anywhere in a line.
const flat = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').replace(/##(?=\[)/g, '## ').trim();
const cut = (s, n) => (flat(s).length <= n ? flat(s) : `${flat(s).slice(0, n - 1)}…`);

const raw = readFileSync(process.argv[2], 'utf8');
let r;
try { r = JSON.parse(raw); } catch { r = null; }
if (!r || !Array.isArray(r.claims) || typeof r.gate_passed !== 'boolean') {
  for (const line of raw.split(/\r\n|[\n\r\u2028\u2029]/).slice(0, 40)) if (flat(line)) console.log(`  faultline: ${cut(line, 300)}`);
  process.exit(1);
}

const label = (c) => (c.verdict === 'UNCHECKED' ? 'NOT CHECKED' : flat(c.status || c.verdict).toUpperCase());
console.log('=== FAULTLINE GUARD ===');
console.log(`Provider:     ${flat(r.provider)}`);
console.log(`Overall Risk: ${flat(r.overall_risk).toUpperCase()}`);
console.log(`Claims:       ${r.claims.length}\n`);
if (r.claims.length === 0) console.log('  No verifiable factual claims were found in this text.\n');
for (const c of r.claims) {
  console.log(`  ${MARK[c.verdict] ?? '[  ]'} ${label(c).padEnd(12)} ${cut(c.claim, 88)}`);
  if (c.note) console.log(`       note: ${cut(c.note, 96)}`);
  if (c.evidence_url) console.log(`       source: ${flat(c.evidence_url)}`);
  if (c.provenance?.provider) console.log(`       checked by ${flat(c.provenance.provider)} (${flat(c.provenance.model)}) at ${flat(c.provenance.verifiedAt)}`);
  if (c.verdict === 'UNCHECKED' && WHY[c.unchecked_reason]) console.log(`       NOT CHECKED: ${WHY[c.unchecked_reason]}. This is not a verdict.`);
}
if (r.degraded) console.log(`\n! DEGRADED: ${r.unchecked_count} claim(s) could not be checked. Unchecked is not the same as clean.`);
if (r.fail_on === null) console.log('\nAdvisory mode: the step passes whatever the verdicts are. Set guard-fail-on to gate.');
else if (r.gate_passed) console.log(`\n✓ Gate PASSED (guard-fail-on: ${flat(r.fail_on)}).`);
else console.log(`\n✗ Gate FAILED (guard-fail-on: ${flat(r.fail_on)}): ${r.failure_reason === 'degraded' ? 'some claims could not be checked, and the gate does not pass unchecked claims' : 'a verdict tripped it, see the table'}.`);
