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
