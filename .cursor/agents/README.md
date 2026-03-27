# Custom subagents

Project subagents for Cursor. Each file is a markdown document with YAML frontmatter and a prompt.

**Official docs:** [Cursor Subagents](https://cursor.com/docs/subagents)

## Configuration (YAML frontmatter)

| Field | Required | Description |
|-------|----------|-------------|
| `name` | No | Unique identifier (lowercase, hyphens). Defaults to filename. |
| `description` | No | When to use this subagent. Agent uses this for delegation. |
| `model` | No | `fast`, `inherit`, or specific model ID. Defaults to `inherit`. |
| `readonly` | No | If `true`, subagent has restricted write permissions. |
| `background` | No | If `true`, runs in background without waiting. |

### Model field guidance

Set `model` in the frontmatter based on the subagent’s task (see rule **model-selection.mdc** for full policy):

| Use case | `model` value | Why |
|----------|----------------|-----|
| Straightforward, tightly-scoped work (search, simple edits, verification, tests) | `fast` | Cost-efficient; sufficient for focused tasks. |
| Reasoning across files, architecture, or multi-step decisions | `inherit` or omit | Uses current chat model; good for deeper work. |
| Plan bulletproof review (one of three iterations) | `inherit` or **specific model ID** | Use different model IDs per iteration (e.g. Opus, GPT, Codex) so each run uses the intended model. |
| Simple grep/read-style tasks | `fast` | Avoid expensive models for trivial work. |

The orchestrator chooses *which* subagent to invoke; the subagent’s `model` field determines *which model* runs it. The Task tool’s per-call model param is often ignored — set the model in this file.

## Invocation

- **Explicit:** `/verifier confirm the auth flow is complete` or "Use the verifier subagent to..."
- **Automatic:** Agent delegates based on task complexity and each subagent's `description`.

## Subagents in this project

### General

- **verifier** — Validates completed work; runs tests and reports what passed or is incomplete.
- **debugger** — Root cause analysis for errors and test failures; minimal fix and verification.
- **test-runner** — Proactively runs tests and fixes failures.
- **security-auditor** — Reviews auth, payments, and sensitive data for vulnerabilities.

### Plan bulletproof review (see rule `plan-bulletproof-review.mdc`)

Three subagents for the 3-iteration failure-mode review when a plan is created or finalized:

- **plan-review-opus** — Iteration 1. Invoke with `/plan-review-opus` and pass the plan in the prompt.
- **plan-review-gpt** — Iteration 2. Invoke with `/plan-review-gpt`.
- **plan-review-codex** — Iteration 3. Invoke with `/plan-review-codex`.

To use **different models** per iteration (recommended), set the `model` field in each file to your Cursor model ID (e.g. Claude 4.6 Opus, GPT-5.4, Codex). With `model: inherit` (default), all three use the current chat model unless you run them in separate chats and pick a different model each time.

## Built-in subagents (no config needed)

Cursor provides **explore** (codebase search), **bash** (shell commands), and **browser** (MCP browser). They are used automatically when appropriate.
