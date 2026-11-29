# Measurement and rollout protocol

## Controlled comparison
Run matched baseline and candidate tasks using the same fixture, model version, permissions, tool access, acceptance rubric and cache state. Randomize order where practical; separate cold and warm runs. Include debugging, repository review, design QA, data analysis, simple answers and continuation tasks. Record every attempt, including retries, tools and subagents; do not omit failures.

## Minimal sanitized record
Record pair_id, task_class, variant, provider, model_version, fixture_revision, cache_state, input_tokens_total, output_tokens_total, provider_total_tokens, cached_input_tokens, reasoning_tokens, actual_cost, currency, elapsed_ms, attempt_count, tool_calls, delegated_runs, success, quality_pass, mandatory_gates_pass, evidence_ref, unknown_fields. Normalize provider counters using current documentation; cached and reasoning tokens may be subsets, not additive totals. Missing telemetry is UNKNOWN, not zero. Do not capture raw prompts, credentials, private records or payloads.

## Decision
Compare aggregate tokens and cost per accepted successful task, task success rate, quality, rework and latency using comparable pairs; include failed attempts in the numerator. Do not promote with failed mandatory gates, quality regressions, worse completion or incomplete evidence. Establish tolerances from approved real measurements. Bind results to model, fixture and exact skill revision. No unapproved spend.

## Host routing
Claude Code: local instructions and applicable skill; supported compaction/caching and usage reports only. Codex/ChatGPT: repository instructions and available local skills. Muse: existing Muse operator contract, authorized provider mode, unknown telemetry when unavailable. Product Design: normal supported workflow, approved brand/source references and visual QA. Data: personal working conventions, authoritative metric definitions and validation. Other agents: reviewed portable copy without new privileges or subscriptions. A repository file does not establish native plugin installation.

## Public source notes
Claude context/continuation guidance: https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/prompt-templates-and-variables
OpenAI pricing distinctions: https://platform.openai.com/pricing/
Verify current host-specific behavior before enabling controls. These sources inform design, not measured portfolio savings.

## Accuracy-first DeepSeek comparison and portfolio rollout

For cross-provider comparisons, vary provider/model as the explicit experimental factor rather than requiring identical model versions across providers. Pin each version and record comparable effort, tool permissions, fixture revision, cache state, concurrency and acceptance rubric. Separate model-only from tool-assisted tasks. Use authorized synthetic fixtures; no private project data or paid execution without separate approval.

Record time to first useful answer and time to verified acceptance, including retries, tools and delegated work. Report median and p95 latency, sample count, correctness, completion rate and tokens per accepted task; retain failed attempts and unknown telemetry. Use paired trials and predeclare sample size and acceptance criteria. A faster candidate with worse correctness, completion, privacy, security or mandatory gate results does not qualify. No superiority claim without measured comparable evidence.

FCR coordinates versioned rollout receipts; Chief orchestrates bounded work, PromptOS distributes reviewed portable instructions, and SolContinuity independently evaluates evidence where available. Product repositories retain their local instructions, authority and verification requirements. Record exact policy revision, target repository/head, adoption evidence, rollback and next gate. A policy commit is not runtime activation or measured improvement.

## PR submission preflight

Before creating or editing a pull request, inspect the target repository's current PR template and evidence validators. Populate every required heading with substantive scope-specific text. Where the five-section contract applies, use exact level-three headings Scope, Verification, Evidence, Limits, and Rollback. Validate the proposed body against the actual repository rules before submission. Read back the submitted body and exact head, then inspect hosted checks. Distinguish observed results from unrun checks; never fabricate evidence or weaken validators. A body-format pass does not verify its claims.

## Latency acceptance and cross-provider benchmarking (v1.3)

Record time_to_first_useful_ms (first correct actionable answer or independently useful result), time_to_verified_completion_ms (all acceptance criteria and required gates satisfied), and tool_wait_ms when observable. Include retries, setup, verification, queue time and delegated work in completion wall time; overlapping calls count once in elapsed wall time. Distinguish incomplete/censored tasks from accepted completions. Missing clocks remain UNKNOWN.

For within-host comparisons use the matched protocol above. For cross-provider comparisons, keep task fixtures, acceptance rubric, permissions, tool capability and cache state comparable; explicitly record provider/model/version, region/network conditions where available, and differences in execution environment. Do not pool materially different task classes or cold/warm conditions. Report median and p95 latency with sample count and success/quality/gate-pass rates; report incomplete observations and failed attempts separately. Compare cost and tokens only with documented compatible units. A quick partial reply is not a completed task.

Promote a latency optimization only when mandatory gates remain satisfied and quality and completion rates do not regress under predeclared acceptance criteria. Set an explicit speed target before authorized measurement; no claim of beating DeepSeek or another host from a single anecdote, synthetic fixture, policy change or unavailable telemetry. Use existing sanitized timing records or synthetic fixtures first; no paid benchmarks, private prompt exports or external data transfers without separate approval.

## Offline verifier

From repository root run:

- `node --test .agents/skills/control-room-token-efficient-execution/scripts/compare.test.mjs` (also included in the default npm test script).
- `node .agents/skills/control-room-token-efficient-execution/scripts/compare.mjs .agents/skills/control-room-token-efficient-execution/scripts/example.json` for synthetic demonstration only.

For real measurements supply a sanitized JSON file of the same schema. One cohort per comparison; every pair has one baseline and one candidate. Include normalized token totals for all attempts and delegated work once, and end-to-end wall time including setup and verification. Null first useful time is permitted only for incomplete tasks. Extra fields, invalid counts, missing pairs and unknown token totals fail closed. Median and p95 use nearest rank. Incomplete tasks prevent headline savings. Outputs identify evidence as input-reported and never grant promotion authority. Independently verify record authenticity, completeness, compatible provider accounting and comparable conditions before interpreting savings. Actual cost is not calculated by this minimal tool. No network or paid calls are made.
