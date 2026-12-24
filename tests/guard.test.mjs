// node --test tests/guard.test.mjs   (GUARD_SH points the test at another script, to show it red on the old one)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const SCRIPT = process.env.GUARD_SH ?? path.resolve(import.meta.dirname, '../scripts/guard.sh');
const claim = (verdict, over = {}) => ({ claim: 'Water boils at 50 degrees.', verdict, status: null, note: 'Sources say 100.', evidence_url: 'https://example.org/a', unchecked_reason: null, provenance: null, ...over });
const report = (passed, over = {}) => JSON.stringify({ provider: 'stub', overall_risk: 'high', claims_total: 1, degraded: false, unchecked_count: 0, fail_on: 'refuted', gate_passed: passed, failure_reason: passed ? null : 'verdict', claims: [claim(passed ? 'VERIFIED' : 'REFUTED')], ...over });

/** Runs guard.sh with a stand-in engine that gives answers[n] on its n-th call. */
function run(answers, env = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'guard-'));
  answers.forEach(([out, code], i) => { writeFileSync(path.join(dir, `out${i + 1}`), out); writeFileSync(path.join(dir, `code${i + 1}`), String(code)); });
  writeFileSync(path.join(dir, 'faultline'), `#!/usr/bin/env bash\ncat > /dev/null\nn=$(( $(cat "${dir}/calls" 2>/dev/null || echo 0) + 1 )); echo $n > "${dir}/calls"\nprintf '%s\\n' "$@" > "${dir}/args"\n[ -e "${dir}/out$n" ] || n=${answers.length}\ncat "${dir}/out$n"; exit $(cat "${dir}/code$n")\n`);
  chmodSync(path.join(dir, 'faultline'), 0o755); writeFileSync(path.join(dir, 'gh'), '');
  const r = spawnSync('bash', [SCRIPT], { cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, GITHUB_OUTPUT: path.join(dir, 'gh'), FL_TEXT: 'Water boils at 50 degrees.', FL_PROVIDER: '', FL_GUARD_FAIL_ON: 'refuted', ...env } });
  const read = (f) => (existsSync(path.join(dir, f)) ? readFileSync(path.join(dir, f), 'utf8') : '');
  return { code: r.status, log: r.stdout, calls: Number(read('calls') || 0), out: read('gh'), saved: read('faultline-guard.json'), args: read('args') };
}

test('one guard run asks the engine once, and gate, log and file agree', () => {
  // The second answer differs: whoever asks twice gets a file that says one thing and a gate that says another.
  const r = run([[report(false), 1], [report(true), 0]]);
  assert.equal(r.calls, 1);
  assert.equal(r.code, 1);
  assert.match(r.out, /guard-passed=false/);
  assert.equal(JSON.parse(r.saved).gate_passed, false);
  assert.match(r.log, /\[!!\] REFUTED\s+Water boils/);
  assert.match(r.log, /Gate FAILED \(guard-fail-on: refuted\)/);
});

test('a passing answer passes', () => {
  const r = run([[report(true), 0]]);
  assert.deepEqual([r.code, r.calls], [0, 1]);
  assert.match(r.out, /guard-passed=true/);
  assert.match(r.log, /Gate PASSED/);
});

test('the words of CLI 0.13.0 get the same marks as the ones before it', () => {
  const r = run([[report(false, { claims: ['SUPPORTED', 'CONTRADICTED', 'UNVERIFIED', 'VERIFIED', 'REFUTED', 'UNSUPPORTED'].map((v) => claim(v)) }), 1]]);
  for (const [mark, word] of [['OK', 'SUPPORTED'], ['!!', 'CONTRADICTED'], ['\\?\\?', 'UNVERIFIED'], ['OK', 'VERIFIED'], ['!!', 'REFUTED'], ['\\?\\?', 'UNSUPPORTED']]) {
    assert.match(r.log, new RegExp(`\\[${mark}\\] ${word}\\s+Water boils`));
  }
});

test('advisory: no gate is asked for, and the step passes', () => {
  const r = run([[report(true, { fail_on: null, claims: [claim('REFUTED')] }), 0]], { FL_GUARD_FAIL_ON: '' });
  assert.equal(r.code, 0);
  assert.doesNotMatch(r.args, /--fail-on/);
  assert.match(r.log, /Advisory mode/);
});

test('an unchecked claim says so and gives the reason', () => {
  const r = run([[report(false, { degraded: true, unchecked_count: 1, failure_reason: 'degraded', claims: [claim('UNCHECKED', { unchecked_reason: 'provider_error' })] }), 1]]);
  assert.match(r.log, /NOT CHECKED: the provider errored/);
  assert.match(r.log, /1 claim\(s\) could not be checked/);
});

test('an engine error reaches the log and fails the gate', () => {
  const r = run([['Error: no provider key found.', 1]]);
  assert.equal(r.code, 1);
  assert.match(r.log, /no provider key found/);
});

test('no readable report never passes a gate, even with exit code 0', () => {
  for (const out of ['', '{}', 'null', '{"claims":']) {
    const r = run([[out, 0]]);
    assert.equal(r.code, 1, out);
    assert.match(r.out, /guard-passed=false/);
  }
});

test('text from the pull request cannot give the runner a command', () => {
  const evil = 'x\n::error::owned\r::set-output name=a::b\u2028::warning::c ##[add-mask]e ###[error]owned ##\u0000[set-output]x';
  const logs = [run([[report(false, { provider: evil, claims: [claim('REFUTED', { claim: evil, note: evil, evidence_url: evil, status: evil })] }), 1]]).log, run([[evil, 1]]).log];
  for (const log of logs) for (const line of log.split(/[\n\r\u2028]/)) assert.ok(!line.trimStart().startsWith('::') && !line.includes('##['), line);
});

test('empty text asks nothing', () => {
  const r = run([[report(true), 0]], { FL_TEXT: ' \n ' });
  assert.deepEqual([r.code, r.calls], [0, 0]);
});
