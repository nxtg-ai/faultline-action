# Faultline AI Trust & Safety Scanner

[![Release stage: alpha](https://img.shields.io/badge/stage-alpha-orange.svg)](https://github.com/nxtg-ai/faultline-pro/blob/main/CHANGELOG.md)
[![GitHub Marketplace](https://img.shields.io/badge/Marketplace-Faultline-blue?logo=github)](https://github.com/marketplace/actions/faultline-ai-trust-safety-scanner)
[![License](https://img.shields.io/badge/License-Apache_2.0-green.svg)](LICENSE)

> **Release stage: alpha.** Usable today, with sharp edges. Measured accuracy, not pre-registered: on 2026-11-06 the hosted engine (judge model `gemini-2.5-flash`) scored 0.755 balanced accuracy [95% CI 0.678, 0.829] on the 193 true-or-false claims in a 200-claim, human-labelled Factcheck-Bench sample. Four runs on that sample that week read 0.755 to 0.802. Supported counts as true and contradicted as false; mixed and unverified count as wrong. The production judge model changed on 2026-11-14 and the hosted engine has not been re-measured since. Method and the full record: the [faultline-pro README](https://github.com/nxtg-ai/faultline-pro#readme). The Faultline engine may change before 1.0. This action stays on `v1`: its inputs and outputs are stable.

Forensic AI output verification for your CI pipeline: flags possible hallucination, manipulation and policy issues in AI-generated content for review, before it ships.

Results appear as **inline PR annotations** and **Security tab alerts** via GitHub Code Scanning.

---

## Usage

```yaml
# .github/workflows/faultline.yml
name: Faultline AI Safety Scan

on:
  push:
    branches: [main]
  pull_request:

permissions:
  security-events: write
  contents: read
  actions: read

jobs:
  faultline:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1

      - name: Faultline AI Trust & Safety Scan
        uses: nxtg-ai/faultline-action@v1
        with:
          input: 'docs/ai-output.md'
          fail-on: 'high'
        env:
          GEMINI_API_KEY: ${{ secrets.GEMINI_API_KEY }}
```

SARIF results are automatically uploaded to GitHub Code Scanning — no extra steps needed.

---

## Inputs

| Input | Description | Default |
|-------|-------------|---------|
| `mode` | `scan` (a file in the repo) or `guard` (a block of text) | `scan` |
| `input` | scan mode — file to scan (repo-relative path) | `README.md` |
| `text` | guard mode — text to check. Treated as data, never as shell input. | _(empty)_ |
| `fail-on` | scan mode — minimum severity to fail the build: `critical`, `high`, `medium`, `low` | `high` |
| `guard-fail-on` | guard mode — `refuted` or `unsupported`; CLI 0.13.0 and newer also take their new names, `contradicted` and `unverified`. Empty means advisory. | _(empty)_ |
| `provider` | AI provider: `gemini`, `openai`, `claude`, `perplexity`, `mock`. Auto-detected from env vars if not set. | _(auto)_ |
| `version` | Version of `@nxtg/faultline` to install. Pin for reproducible runs. | `latest` |
| `output-path` | scan mode — path to write SARIF output | `faultline.sarif` |
| `upload-sarif` | Upload SARIF to code scanning. Needs `security-events: write`. | `true` |

---

## Outputs

| Output | Description |
|--------|-------------|
| `sarif-file` | scan mode — path to the generated SARIF file |
| `verdict-count` | scan mode — number of results in the report |
| `highest-severity` | scan mode — highest severity found: `high`, `medium`, `low`, `none` |
| `guard-passed` | guard mode — `"true"` when the gate passed |
| `guard-json` | guard mode — path to the JSON verdict report |

---

## Guard mode — check a PR body

`scan` mode checks a file. `guard` mode checks a block of text, which is what you
want for a PR description, release notes, or an agent's summary of its own work.

```yaml
name: Check PR description

on:
  pull_request:
    types: [opened, edited, synchronize]

permissions:
  contents: read

jobs:
  check-pr-body:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1

      - uses: nxtg-ai/faultline-action@v1
        with:
          mode: 'guard'
          text: ${{ github.event.pull_request.body }}
          guard-fail-on: 'refuted'      # omit to report without failing
        env:
          GEMINI_API_KEY: ${{ secrets.GEMINI_API_KEY }}
```

The text is checked once per run. The table in the log, the file at `guard-json` and
the result of the step all come from that one check. (Up to v1.1.4 it was checked
twice, which cost twice and could give two different answers.)

Without `guard-fail-on` the step reports and always passes. With it, the step
fails on a refuted claim — **and also fails when verification was degraded**, on
the grounds that claims which were never checked are not claims that passed.

The PR body is passed to the action as data. It is written to a file with
`printf %s` and piped in; it is never interpolated into a shell command, so a
body containing `$(...)` or backticks cannot execute.

---

## How Results Appear

After the action runs, findings appear in two places:

1. **Security → Code scanning alerts**: Every finding with file and line context
2. **PR → Files changed**: Inline annotations on the exact lines with issues

Findings are categorised by the Faultline rule that fired:
- `faultline/verification/contradicted` — claim contradicted by evidence
- `faultline/verification/mixed` — claim has mixed supporting evidence
- `faultline/eu-ai-act/*` — flags text patterns for your own review; not a legal assessment
- Custom rules: `pii`, `bias`, `toxicity`, `manipulation`, and more

---

## Modes

### Rules only (`provider: mock` — no API key required)

```yaml
- uses: nxtg-ai/faultline-action@v1
  with:
    input: 'README.md'
    provider: 'mock'
    fail-on: 'critical'
```

Runs the deterministic rule checks — PII, toxicity, bias, shell injection, and
the `faultline/eu-ai-act/*` text patterns — with no external API call. Zero
cost, instant, and enough to enforce policy on generated content.

**It does not verify any claim.** The `mock` provider returns `supported` for
every claim it is given. That is fine for rule enforcement and for wiring up CI,
but a mock run can never disagree with the text, so do not read a green mock run
as "the claims check out."

### Live AI Verification (API key required)

There are two ways to run a live check.

**With a Faultline API key (hosted).** Set `FAULTLINE_API_KEY` as a repository
secret. The check then runs on the hosted Faultline API, which retrieves its own
evidence, so you need no provider key of your own. Both `scan` and `guard` mode
use it. Keys and plans: [faultline.nxtg.ai/pricing](https://faultline.nxtg.ai/pricing).

```yaml
- uses: nxtg-ai/faultline-action@v1
  with:
    input: 'docs/ai-output.md'
    fail-on: 'high'
  env:
    FAULTLINE_API_KEY: ${{ secrets.FAULTLINE_API_KEY }}
```

When `FAULTLINE_API_KEY` is set, the check runs on the hosted API and any
provider key in the same step is not used. The hosted API applies its own rules
and confidence threshold; rules from a local Faultline config are not applied.
If the API refuses the key or cannot be reached, nothing is reported as a
verdict: in scan mode the step fails with the reason, and in guard mode it says
no claims were checked and fails only when `guard-fail-on` is set.

**With your own provider key (local).** Set your provider's API key as a
repository secret, then pass it as an env var. The check runs inside the job:

```yaml
- uses: nxtg-ai/faultline-action@v1
  with:
    input: 'docs/ai-output.md'
    fail-on: 'high'
  env:
    GEMINI_API_KEY: ${{ secrets.GEMINI_API_KEY }}     # Gemini; web search needs billing turned on
    OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}     # GPT-4o-mini
    ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }} # Claude
    PERPLEXITY_API_KEY: ${{ secrets.PERPLEXITY_API_KEY }} # Perplexity Sonar (with citations)
```

The provider is auto-detected from whichever key is present. Use `provider: 'gemini'` to force a specific provider.

**For evidence, use a hosted Faultline key.** It searches the web for every claim. With
your own keys, Gemini is the one that searches (the `googleSearch` tool): see below. The others judge from the model's own knowledge and return verdicts with no source URLs attached — useful
as a signal, but not evidence you can show anyone.

Get a Gemini API key at [aistudio.google.com](https://aistudio.google.com/apikey) and turn on
billing for it: Google's web search is not part of the free tier (its price page, read
2026-12-24). Use CLI version 0.12.6 or newer, which searches the web for each claim. Most
claims then get a verdict with pages to open, but not every one: a search can bring back no
page, and such a claim reads `UNVERIFIED`. A false sentence that does not say what it is
about ("It stands 300 metres tall.") can read `SUPPORTED` (`VERIFIED` before CLI 0.13.0). Google also limits searches a day,
with billing on too; a claim past the limit is reported as not checked.

---

## What this repo's own CI proves

The workflow in `.github/workflows/test.yml` runs the action against fixtures in
`fixtures/`, and is deliberately split by what each job can actually establish:

| Job | Proves | Needs a secret |
|---|---|---|
| `RED — seeded-bad fixture must fail` | The gate fails on bad content | No |
| `GREEN — clean fixture must pass` | Clean content passes, with a report | No |
| `SARIF — valid report` | The report is well-formed and not empty for bad content | No |
| `GUARD SCRIPT` | Guard asks the engine once; log, saved report and gate agree; text cannot give the runner a command | No |
| `GUARD — text mode` | Guard runs, stays advisory, and treats input as data (injection canary) | No |
| `LIVE — real verification` | A known-false claim is actually refuted against sources | Yes — `GEMINI_API_KEY` |

All but the last run on every PR without a key. Only the last one exercises
**verification**, because the `mock` provider looks nothing up and so can never
catch a false claim. Without the `GEMINI_API_KEY` secret
that job emits a warning saying real verification was not exercised, rather than
passing quietly and leaving the impression it was.

---

## Required Permissions

```yaml
permissions:
  security-events: write   # upload SARIF to Code Scanning
  contents: read           # checkout the repo
  actions: read            # read action metadata
```

---

## License

Apache 2.0 — see [LICENSE](LICENSE).

Built by [NXTG.ai](https://nxtg.ai).
