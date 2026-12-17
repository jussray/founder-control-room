import { verifyCodexRepairArtifact, type CodexRepairArtifactWitness } from '../review/codexRepairArtifact.js';
import { verifyCodexFinding, type CodexFindingSubject, type CodexFindingObservation } from '../review/codexRepairProposal.js';
import { evaluateFcrRequiredChecks } from "./fcrRequiredChecksProof.js";
import { Octokit } from "@octokit/rest";
import type { RestEndpointMethodTypes } from "@octokit/rest";
import type {
  RepositoryProvider,
  ProjectRepo,
  FileEntry,
  RepositoryRef,
  VerificationSignal,
  VerificationSignalStatus,
  WorkflowAttemptObservation,
  MainReleaseProvenanceObservation,
  FcrBrowserWitnessObservation,
  FcrBrowserWitnessKind,
  RequiredChecksObservation,
  ReviewSignal,
  ReviewSignalState,
  PullRequestReviewContext,
  PullRequestObservation,
  Diff,
  DiffFile,
  Patch,
  RulesetConfig,
  RulesetResult,
} from "./RepositoryProvider.js";

const FCR_CODE_SCANNING_TOOL = "CodeQL";
const FCR_CODE_SCANNING_SECURITY_THRESHOLD = "high_or_higher";
const FCR_CODE_SCANNING_ALERTS_THRESHOLD = "all";
const FCR_REVIEW_OWNED_RULE_TYPES = new Set([
  "pull_request",
  "required_status_checks",
  "code_scanning",
  "non_fast_forward",
  "deletion",
  // Legacy pre-merge deployment gates are FCR-owned policy. They must not be
  // carried into the canonical review membrane because production deployment
  // is authorized only for exact current main after merge.
  "required_deployments",
]);
const FCR_REVIEW_PRESERVABLE_RULE_TYPES = new Set([
  "required_linear_history",
  "code_quality",
  "copilot_code_review",
  // Keep signed-commit enforcement already active in the provider ruleset.
  "required_signatures",
]);

export interface GitHubProviderConfig {
  token: string;
  /** Maps Control Room projectId -> "owner/repo". */
  projectMap: Record<string, string>;
  /**
   * Overrides Octokit's API base URL. Only ever set via GITHUB_API_BASE_URL
   * for pointing at a fake GitHub REST server in e2e/ — never set in
   * production, where this must remain unset so Octokit talks to the real
   * api.github.com.
   */
  baseUrl?: string;
}

/**
 * First RepositoryProvider implementation. Talks to GitHub via Octokit so
 * every other Control Room subsystem can stay repository-agnostic.
 * Nothing outside this file should import `@octokit/rest`.
 */
export class GitHubProvider implements RepositoryProvider {
  readonly name = "github";
  private octokit: Octokit;
  private projectMap: Record<string, string>;
  private readonly resolvedRefs = new Map<string, string>();
  private readonly pullRequestContextByProject = new Map<string, PullRequestReviewContext>();

  constructor(config: GitHubProviderConfig) {
    this.octokit = new Octokit({ auth: config.token, ...(config.baseUrl ? { baseUrl: config.baseUrl } : {}) });
    this.projectMap = config.projectMap;
  }

  private locate(projectId: string): { owner: string; repo: string } {
    const locator = this.projectMap[projectId];
    if (!locator) {
      throw new Error(
        `GitHubProvider: no repo mapped for projectId "${projectId}"`,
      );
    }
    const [owner, repo] = locator.split("/");
    if (!owner || !repo) {
      throw new Error(
        `GitHubProvider: malformed locator "${locator}" for "${projectId}" (expected "owner/repo")`,
      );
    }
    return { owner, repo };
  }

  private resolvedRefKey(projectId: string, ref: string): string {
    return `${projectId}:${ref}`;
  }

  async getProject(projectId: string): Promise<ProjectRepo> {
    const { owner, repo } = this.locate(projectId);
    const { data } = await this.octokit.repos.get({ owner, repo });
    return {
      projectId,
      name: data.name,
      provider: this.name,
      defaultBranch: data.default_branch,
      locator: `${owner}/${repo}`,
      isActive: !data.archived,
    };
  }

  async listFiles(
    projectId: string,
    ref: string,
    path = "",
  ): Promise<FileEntry[]> {
    const { owner, repo } = this.locate(projectId);
    const { data } = await this.octokit.repos.getContent({
      owner,
      repo,
      ref,
      path,
    });
    const entries = Array.isArray(data) ? data : [data];
    return entries.map((entry) => ({
      path: entry.path,
      type: entry.type === "dir" ? "dir" : "file",
      size: "size" in entry ? entry.size : undefined,
    }));
  }

  async readFile(projectId: string, ref: string, path: string): Promise<string> {
    const { owner, repo } = this.locate(projectId);
    const { data } = await this.octokit.repos.getContent({
      owner,
      repo,
      ref,
      path,
    });
    if (Array.isArray(data) || data.type !== "file" || !("content" in data)) {
      throw new Error(`GitHubProvider: "${path}"@${ref} is not a readable file`);
    }
    return Buffer.from(data.content, "base64").toString("utf-8");
  }

  async resolveRef(projectId: string, ref: string): Promise<string> {
    const { owner, repo } = this.locate(projectId);
    const { data } = await this.octokit.repos.getBranch({
      owner,
      repo,
      branch: ref,
    });
    const sha = data.commit.sha.toLowerCase();
    this.resolvedRefs.set(this.resolvedRefKey(projectId, ref), sha);
    return sha;
  }

  async getRef(projectId: string, ref: string): Promise<RepositoryRef> {
    const { owner, repo } = this.locate(projectId);
    const { data } = await this.octokit.repos.getCommit({ owner, repo, ref });
    return {
      name: ref,
      commitSha: data.sha,
      committedAt: data.commit.committer?.date ?? data.commit.author?.date ?? undefined,
    };
  }

  async listVerificationSignals(
    projectId: string,
    ref: string,
  ): Promise<VerificationSignal[]> {
    const { owner, repo } = this.locate(projectId);
    const resolved = await this.getRef(projectId, ref);
    const { data } = await this.octokit.checks.listForRef({
      owner,
      repo,
      ref: resolved.commitSha,
      per_page: 100,
      filter: "latest",
    });

    return data.check_runs.map((run) => ({
      id: String(run.id),
      name: run.name,
      status: mapCheckStatus(run.status, run.conclusion),
      commitSha: run.head_sha,
      provider: this.name,
      issuer: run.app?.id != null
        ? {
            kind: "app" as const,
            id: String(run.app.id),
            name: run.app.slug ?? undefined,
          }
        : undefined,
      startedAt: run.started_at ?? undefined,
      completedAt: run.completed_at ?? undefined,
      detailsUrl: run.details_url ?? undefined,
    }));
  }

  async readCodexReviewFinding(projectId: string, subject: CodexFindingSubject): Promise<CodexFindingObservation> {
    const {owner,repo}=this.locate(projectId);
    const [pr,review,comment]=await Promise.all([
      this.octokit.pulls.get({owner,repo,pull_number:subject.pullRequest}),
      this.octokit.pulls.getReview({owner,repo,pull_number:subject.pullRequest,review_id:subject.reviewId}),
      this.octokit.pulls.getReviewComment({owner,repo,comment_id:subject.commentId}),
    ]);
    const [liveBase,liveHead]=await Promise.all([
      this.octokit.repos.getBranch({owner,repo,branch:'main'}),
      this.octokit.repos.getBranch({owner,repo,branch:pr.data.head.ref}),
    ]);
    return verifyCodexFinding(owner+'/'+repo,subject,pr.data,review.data,comment.data,liveBase.data.commit.sha,liveHead.data.commit.sha);
  }

  async readCodexRepairArtifact(projectId:string,finding:CodexFindingObservation,runId:number):Promise<CodexRepairArtifactWitness>{
    const {owner,repo}=this.locate(projectId);
    if(finding.repository!==owner+'/'+repo||!Number.isSafeInteger(runId)||runId<=0)throw Error('codex_artifact_subject_invalid');
    const [run,jobs,artifacts]=await Promise.all([
      this.octokit.actions.getWorkflowRun({owner,repo,run_id:runId}),
      this.octokit.actions.listJobsForWorkflowRun({owner,repo,run_id:runId,per_page:100}),
      this.octokit.actions.listWorkflowRunArtifacts({owner,repo,run_id:runId,per_page:100}),
    ]);
    return verifyCodexRepairArtifact(finding,runId,run.data,jobs.data,artifacts.data);
  }

  async readFcrRequiredChecks(projectId: string, commitSha: string): Promise<RequiredChecksObservation | null> {
    const { owner, repo } = this.locate(projectId);
    if (projectId !== "founder-control-room" || `${owner}/${repo}`.toLowerCase() !== "jussray/founder-control-room" ||
        !/^[0-9a-f]{40}$/.test(commitSha)) return null;
    const [rules, first] = await Promise.all([
      this.octokit.repos.getBranchRules({ owner, repo, branch: "main", per_page: 100 }),
      this.octokit.checks.listForRef({ owner, repo, ref: commitSha, filter: "latest", per_page: 100 }),
    ]);
    if (rules.headers.link?.includes('rel="next"') || rules.data.length >= 100) return null;
    const expected = first.data.total_count;
    if (!Number.isSafeInteger(expected) || expected < 0 || expected > 400) return null;
    const checks = [...first.data.check_runs];
    for (let page = 2; page <= Math.ceil(expected / 100); page++) {
      const next = await this.octokit.checks.listForRef({ owner, repo, ref: commitSha, filter: "latest", per_page: 100, page });
      if (next.data.total_count !== expected) return null;
      checks.push(...next.data.check_runs);
    }
    if (checks.length !== expected || new Set(checks.map(check => check.id)).size !== expected) return null;
    return evaluateFcrRequiredChecks(rules.data.filter(rule => rule.type === "required_status_checks"), checks, commitSha);
  }

  async readFcrBrowserWitness(projectId: string, commitSha: string, kind: FcrBrowserWitnessKind = "version"): Promise<FcrBrowserWitnessObservation | null> {
    const { owner, repo } = this.locate(projectId);
    const canonical = "jussray/founder-control-room";
    const journeys = kind === "critical-journeys";
    const workflow = journeys ? "exact-sha-production-journeys.yml" : "exact-sha-production-witness.yml";
    const expectedJob = journeys ? "Production critical browser journeys" : "Read-only production exact-SHA witness";
    if (projectId !== "founder-control-room" || `${owner}/${repo}`.toLowerCase() !== canonical ||
        !/^[0-9a-f]{40}$/.test(commitSha)) return null;

    const { data } = await this.octokit.actions.listWorkflowRuns({
      owner, repo, workflow_id: workflow, head_sha: commitSha,
      branch: "main", event: "workflow_dispatch", per_page: 1,
    });
    const run = data.workflow_runs[0];
    if (!run || run.head_sha !== commitSha || run.event !== "workflow_dispatch" || run.head_branch !== "main" ||
        run.path !== `.github/workflows/${workflow}` ||
        run.repository?.full_name?.toLowerCase() !== canonical ||
        run.head_repository?.full_name?.toLowerCase() !== canonical ||
        !Number.isSafeInteger(run.id) || run.id < 1 || !Number.isSafeInteger(run.run_attempt) ||
        !run.run_attempt || run.run_attempt < 1 || !run.run_started_at) return null;
    const identity = { runId: String(run.id), attempt: run.run_attempt, startedAt: run.run_started_at };
    if (run.status !== "completed" || (run.conclusion !== "success" && run.conclusion !== "failure")) {
      return { ...identity, status: "unknown" };
    }
    const attempt = await this.readWorkflowAttempt(projectId, identity.runId, identity.attempt);
    if (attempt.runId !== identity.runId || attempt.runAttempt !== identity.attempt ||
        attempt.headSha !== commitSha || attempt.headBranch !== "main" || attempt.event !== "workflow_dispatch" ||
        attempt.status !== "completed" || attempt.conclusion !== run.conclusion || !attempt.jobEvidenceComplete) {
      return { ...identity, status: "unknown" };
    }
    const jobs = attempt.jobs.filter(job => job.name === expectedJob);
    const job = jobs.length === 1 ? jobs[0] : undefined;
    if (job?.status !== "completed" || !/^[1-9][0-9]*$/.test(job.id)) return { ...identity, status: "unknown" };
    const stepsRequired = journeys ? [
      "Bind production journey to current main",
      "Verify production founder and member journeys",
      "Confirm exact main after production browser",
    ] : [
      "Bind requested release identity to current main",
      "Prove Worker, public proxy, and browser share current-main SHA",
    ];
    const proved = stepsRequired.every(name => {
      const steps = job.steps.filter(step => step.name === name);
      return steps.length === 1 && steps[0].status === "completed" && steps[0].conclusion === "success";
    });
    if (proved && job.conclusion === "success" && run.conclusion === "success") {
      return { ...identity, jobId: job.id, status: "verified" };
    }
    return { ...identity, jobId: job.id, status: run.conclusion === "failure" && job.conclusion === "failure" ? "blocked" : "unknown" };
  }

  async readMainReleaseProvenance(projectId: string, commitSha: string): Promise<MainReleaseProvenanceObservation | null> {
    const { owner, repo } = this.locate(projectId);
    const canonical = "jussray/founder-control-room";
    const workflow = "main-release-provenance.yml";
    if (projectId !== "founder-control-room" || `${owner}/${repo}`.toLowerCase() !== canonical ||
        !/^[0-9a-f]{40}$/.test(commitSha)) return null;

    const { data } = await this.octokit.actions.listWorkflowRuns({
      owner, repo, workflow_id: workflow, head_sha: commitSha, branch: "main", event: "push", per_page: 1,
    });
    const run = data.workflow_runs[0];
    if (!run || run.head_sha !== commitSha || run.event !== "push" || run.head_branch !== "main" ||
        run.path !== `.github/workflows/${workflow}` ||
        run.repository?.full_name?.toLowerCase() !== canonical ||
        run.head_repository?.full_name?.toLowerCase() !== canonical ||
        !Number.isSafeInteger(run.id) || run.id < 1 || !Number.isSafeInteger(run.run_attempt) ||
        !run.run_attempt || run.run_attempt < 1) return null;
    const identity = { runId: String(run.id), attempt: run.run_attempt };
    if (run.status !== "completed" || (run.conclusion !== "success" && run.conclusion !== "failure")) {
      return { ...identity, status: "unknown" };
    }
    const attempt = await this.readWorkflowAttempt(projectId, identity.runId, identity.attempt);
    if (attempt.runId !== identity.runId || attempt.runAttempt !== identity.attempt ||
        attempt.headSha !== commitSha || attempt.headBranch !== "main" || attempt.event !== "push" ||
        attempt.status !== "completed" || attempt.conclusion !== run.conclusion || !attempt.jobEvidenceComplete) {
      return { ...identity, status: "unknown" };
    }
    const jobs = attempt.jobs.filter(job => job.name === "Main release provenance");
    const job = jobs.length === 1 ? jobs[0] : undefined;
    const steps = job?.steps.filter(step => step.name === "Verify release provenance against live GitHub state");
    const verifier = steps?.length === 1 ? steps[0] : undefined;
    if (job?.status === "completed" && verifier?.status === "completed" &&
        job.conclusion === "success" && verifier.conclusion === "success" && run.conclusion === "success") {
      return { ...identity, jobId: job.id, status: "verified" };
    }
    if (run.conclusion === "failure") {
      return { ...identity, ...(job?.conclusion === "failure" ? { jobId: job.id } : {}), status: "blocked" };
    }
    return { ...identity, status: "unknown" };
  }

  async readWorkflowAttempt(
    projectId: string,
    runId: string,
    runAttempt: number,
  ): Promise<WorkflowAttemptObservation> {
    const { owner, repo } = this.locate(projectId);
    if (!/^[1-9]\d*$/.test(runId)) {
      throw new Error('GitHubProvider: workflow run id must be a positive integer');
    }
    if (!Number.isSafeInteger(runAttempt) || runAttempt <= 0) {
      throw new Error('GitHubProvider: workflow run attempt must be a positive integer');
    }
    const numericRunId = Number(runId);
    if (!Number.isSafeInteger(numericRunId)) {
      throw new Error('GitHubProvider: workflow run id exceeds the safe integer range');
    }

    const [{ data: run }, { data: jobsPage }] = await Promise.all([
      this.octokit.actions.getWorkflowRunAttempt({
        owner,
        repo,
        run_id: numericRunId,
        attempt_number: runAttempt,
      }),
      this.octokit.actions.listJobsForWorkflowRunAttempt({
        owner,
        repo,
        run_id: numericRunId,
        attempt_number: runAttempt,
        per_page: 100,
        filter: 'all',
      }),
    ]);

    const jobs = jobsPage.jobs.map((job) => ({
      id: String(job.id),
      name: String(job.name ?? '').slice(0, 255),
      status: String(job.status ?? 'unknown').slice(0, 64),
      conclusion: job.conclusion == null ? null : String(job.conclusion).slice(0, 64),
      steps: (job.steps ?? []).map((step) => ({
        number: Number(step.number),
        name: String(step.name ?? '').slice(0, 255),
        status: String(step.status ?? 'unknown').slice(0, 64),
        conclusion: step.conclusion == null ? null : String(step.conclusion).slice(0, 64),
      })),
    }));

    return {
      runId: String(run.id),
      runAttempt: Number(run.run_attempt ?? runAttempt),
      name: String(run.name ?? '').slice(0, 255),
      event: String(run.event ?? '').slice(0, 64),
      status: String(run.status ?? 'unknown').slice(0, 64),
      conclusion: run.conclusion == null ? null : String(run.conclusion).slice(0, 64),
      headSha: String(run.head_sha ?? '').toLowerCase(),
      headBranch: run.head_branch == null ? null : String(run.head_branch).slice(0, 255),
      jobEvidenceComplete: Number(jobsPage.total_count ?? jobs.length) === jobs.length,
      jobs,
    };
  }

  async listReviewSignals(
    projectId: string,
    pullRequestNumber: number,
  ): Promise<ReviewSignal[]> {
    const { owner, repo } = this.locate(projectId);
    if (!Number.isInteger(pullRequestNumber) || pullRequestNumber <= 0) {
      throw new Error("GitHubProvider: pullRequestNumber must be a positive integer");
    }

    const reviews = await this.octokit.paginate(this.octokit.pulls.listReviews, {
      owner,
      repo,
      pull_number: pullRequestNumber,
      per_page: 100,
    });

    return reviews.map((review) => ({
      id: String(review.id),
      reviewerId: review.user?.login ?? "",
      state: mapReviewState(review.state),
      commitSha: review.commit_id ?? "",
      provider: this.name,
      receiptHash: extractSingleReviewReceiptHash(review.body),
      submittedAt: review.submitted_at ?? undefined,
      detailsUrl: review._links?.html?.href ?? undefined,
    }));
  }

  /**
   * Diagnostic read does not enforce review readiness and does not populate
   * pullRequestContextByProject. Merge gates continue to use their own strict
   * getPullRequestReviewContext method.
   */
  async observePullRequest(
    projectId: string,
    pullRequestNumber: number,
  ): Promise<PullRequestObservation> {
    const { owner, repo } = this.locate(projectId);
    if (!Number.isInteger(pullRequestNumber) || pullRequestNumber <= 0) {
      throw new Error("GitHubProvider: pullRequestNumber must be a positive integer");
    }

    const { data } = await this.octokit.pulls.get({
      owner,
      repo,
      pull_number: pullRequestNumber,
    });
    if (data.state !== "open" && data.state !== "closed") {
      throw new Error("GitHubProvider: unsupported pull request state");
    }
    return {
      number: data.number,
      repository: owner + "/" + repo,
      headRepository: data.head.repo?.full_name ?? "",
      baseRef: data.base.ref,
      headRef: data.head.ref,
      baseSha: data.base.sha,
      headSha: data.head.sha,
      authorIdentity: data.user?.login ?? "",
      state: data.state,
      draft: data.draft === true,
      merged: data.merged === true,
    };
  }

  async getPullRequestReviewContext(
    projectId: string,
    pullRequestNumber: number,
  ): Promise<PullRequestReviewContext> {
    const { owner, repo } = this.locate(projectId);
    if (!Number.isInteger(pullRequestNumber) || pullRequestNumber <= 0) {
      throw new Error("GitHubProvider: pullRequestNumber must be a positive integer");
    }

    const { data } = await this.octokit.pulls.get({
      owner,
      repo,
      pull_number: pullRequestNumber,
    });
    if (data.state !== "open") {
      throw new Error(`GitHubProvider: pull request #${pullRequestNumber} must be open for independent review`);
    }
    if (data.draft === true) {
      throw new Error(`GitHubProvider: pull request #${pullRequestNumber} must be ready for review, not draft`);
    }

    const context: PullRequestReviewContext = {
      number: data.number,
      repository: `${owner}/${repo}`,
      headRepository: data.head.repo?.full_name ?? "",
      baseRef: data.base.ref,
      headRef: data.head.ref,
      baseSha: data.base.sha,
      headSha: data.head.sha,
      authorIdentity: data.user?.login ?? "",
    };
    this.pullRequestContextByProject.set(projectId, context);
    return context;
  }

  async createBranch(
    projectId: string,
    baseRef: string,
    name: string,
  ): Promise<string> {
    const { owner, repo } = this.locate(projectId);
    let baseSha: string;
    if (/^[0-9a-f]{40}$/i.test(baseRef)) {
      const expected = baseRef.toLowerCase();
      const { data } = await this.octokit.repos.getCommit({ owner, repo, ref: expected });
      if (/^0{40}$/.test(expected) || data.sha.toLowerCase() !== expected) {
        throw new Error("GitHubProvider: exact base commit could not be verified");
      }
      baseSha = expected;
    } else {
      const base = await this.octokit.repos.getBranch({ owner, repo, branch: baseRef });
      baseSha = base.data.commit.sha;
    }
    await this.octokit.git.createRef({
      owner,
      repo,
      ref: `refs/heads/${name}`,
      sha: baseSha,
    });
    return name;
  }

  async commitPatch(
    projectId: string,
    branch: string,
    patch: Patch,
  ): Promise<string> {
    const { owner, repo } = this.locate(projectId);

    const branchData = await this.octokit.repos.getBranch({
      owner,
      repo,
      branch,
    });
    const baseTreeSha = branchData.data.commit.commit.tree.sha;
    const parentSha = branchData.data.commit.sha;
    if (patch.expectedHeadSha && (
      !/^[0-9a-f]{40}$/i.test(patch.expectedHeadSha)
      || parentSha.toLowerCase() !== patch.expectedHeadSha.toLowerCase()
    )) {
      throw new Error('GitHubProvider: staged patch exact branch head changed before commit');
    }

    const treeEntries = await Promise.all(
      patch.changes.map(async (change) => {
        if (change.delete) {
          return {
            path: change.path,
            mode: "100644" as const,
            type: "blob" as const,
            sha: null,
          };
        }
        const blob = await this.octokit.git.createBlob({
          owner,
          repo,
          content: change.content ?? "",
          encoding: "utf-8",
        });
        return {
          path: change.path,
          mode: "100644" as const,
          type: "blob" as const,
          sha: blob.data.sha,
        };
      }),
    );

    const newTree = await this.octokit.git.createTree({
      owner,
      repo,
      base_tree: baseTreeSha,
      tree: treeEntries,
    });

    const commit = await this.octokit.git.createCommit({
      owner,
      repo,
      message: patch.message,
      tree: newTree.data.sha,
      parents: [parentSha],
      author: patch.authorEmail
        ? { name: patch.authorName, email: patch.authorEmail }
        : undefined,
    });

    await this.octokit.git.updateRef({
      owner,
      repo,
      ref: `heads/${branch}`,
      sha: commit.data.sha,
    });

    return commit.data.sha;
  }

  async compare(projectId: string, base: string, head: string): Promise<Diff> {
    const { owner, repo } = this.locate(projectId);
    const { data } = await this.octokit.repos.compareCommits({
      owner,
      repo,
      base,
      head,
    });

    const files: DiffFile[] = (data.files ?? []).map((file) => ({
      path: file.filename,
      status: mapFileStatus(file.status),
      additions: file.additions,
      deletions: file.deletions,
      patch: file.patch,
    }));

    return {
      base,
      head,
      files,
      aheadBy: data.ahead_by,
      behindBy: data.behind_by,
    };
  }

  async integrate(projectId: string, base: string, head: string): Promise<string> {
    const { owner, repo } = this.locate(projectId);
    const headKey = this.resolvedRefKey(projectId, head);
    const exactHeadSha = /^[0-9a-f]{40}$/i.test(head)
      ? head.toLowerCase()
      : this.resolvedRefs.get(headKey);

    if (!exactHeadSha) {
      throw new Error(
        `GitHubProvider: integrate(${base}, ${head}) requires resolveRef(${head}) immediately beforehand`,
      );
    }

    if (projectId === "founder-control-room") {
      const context = this.pullRequestContextByProject.get(projectId);
      if (!context) {
        throw new Error("GitHubProvider: FCR integration requires provider-backed pull-request context");
      }
      if (context.baseRef !== base || context.headRef !== head) {
        throw new Error(
          `GitHubProvider: FCR integration refs changed after review context: expected ${context.baseRef}<-${context.headRef}, received ${base}<-${head}`,
        );
      }

      const baseKey = this.resolvedRefKey(projectId, base);
      const exactBaseSha = this.resolvedRefs.get(baseKey);
      if (!exactBaseSha) {
        throw new Error(
          `GitHubProvider: FCR integrate(${base}, ${head}) requires resolveRef(${base}) immediately beforehand`,
        );
      }
      if (exactBaseSha !== context.baseSha.toLowerCase()) {
        throw new Error(
          `GitHubProvider: FCR base moved after review context: current ${exactBaseSha}, reviewed ${context.baseSha}`,
        );
      }
      if (exactHeadSha !== context.headSha.toLowerCase()) {
        throw new Error(
          `GitHubProvider: FCR head moved after review context: current ${exactHeadSha}, reviewed ${context.headSha}`,
        );
      }

      this.resolvedRefs.delete(baseKey);
      this.resolvedRefs.delete(headKey);
      this.pullRequestContextByProject.delete(projectId);

      const { data } = await this.octokit.pulls.merge({
        owner,
        repo,
        pull_number: context.number,
        sha: exactHeadSha,
      });
      if (!data.merged || !data.sha) {
        throw new Error(
          `GitHubProvider: pull request #${context.number} did not merge: ${data.message ?? "provider returned no merge SHA"}`,
        );
      }
      return data.sha;
    }

    this.resolvedRefs.delete(headKey);

    const { data } = await this.octokit.repos.merge({
      owner,
      repo,
      base,
      head: exactHeadSha,
    });
    if (!data) {
      throw new Error(
        `GitHubProvider: integrate(${base}, ${exactHeadSha}) produced no merge commit — likely already up to date or conflicting`,
      );
    }
    return data.sha;
  }

  async deleteBranch(projectId: string, branch: string): Promise<void> {
    const { owner, repo } = this.locate(projectId);
    await this.octokit.git.deleteRef({
      owner,
      repo,
      ref: `heads/${branch}`,
    });
  }

  async applyBranchRuleset(
    projectId: string,
    config: RulesetConfig,
  ): Promise<RulesetResult> {
    const { owner, repo } = this.locate(projectId);
    const hardenFounderControlRoomMainReview =
      projectId === "founder-control-room"
      && config.enforcement === "active"
      && config.targetRefs.includes("main");
    const requireNativeHumanReview =
      hardenFounderControlRoomMainReview && config.requiredApprovingReviewCount > 0;

    if (hardenFounderControlRoomMainReview) {
      const errors = fcrMainRulesetConfigErrors(config);
      if (errors.length > 0) {
        throw new Error(`GitHubProvider: FCR main ruleset config rejected: ${errors.join("; ")}`);
      }
    }

    type RepoRule = NonNullable<
      RestEndpointMethodTypes["repos"]["createRepoRuleset"]["parameters"]
    >["rules"] extends (infer R)[] | undefined
      ? R
      : never;

    const reviewRules: RepoRule[] = [];
    if (config.requirePullRequest) {
      reviewRules.push({
        type: "pull_request",
        parameters: {
          dismiss_stale_reviews_on_push: hardenFounderControlRoomMainReview,
          require_code_owner_review: requireNativeHumanReview,
          require_last_push_approval: requireNativeHumanReview,
          required_approving_review_count: config.requiredApprovingReviewCount,
          required_review_thread_resolution: true,
        },
      });
    }
    if (hardenFounderControlRoomMainReview) {
      reviewRules.push({
        type: "code_scanning",
        parameters: {
          code_scanning_tools: [{
            tool: FCR_CODE_SCANNING_TOOL,
            security_alerts_threshold: FCR_CODE_SCANNING_SECURITY_THRESHOLD,
            alerts_threshold: FCR_CODE_SCANNING_ALERTS_THRESHOLD,
          }],
        },
      });
    }
    // For FCR main, strict status/base-freshness is deliberately moved to a
    // second no-bypass ruleset below. Other projects retain the prior single
    // ruleset behavior.
    if (config.requiredStatusCheckNames.length > 0 && !hardenFounderControlRoomMainReview) {
      reviewRules.push({
        type: "required_status_checks",
        parameters: {
          do_not_enforce_on_create: false,
          required_status_checks: config.requiredStatusCheckNames.map((context) => ({ context })),
          strict_required_status_checks_policy: true,
        },
      });
    }
    if (config.blockForcePushes) reviewRules.push({ type: "non_fast_forward" });
    if (config.blockDeletion) reviewRules.push({ type: "deletion" });

    const bypassActors = (config.bypassActors ?? []).map((actor) => {
      if (actor.kind === "app") {
        return {
          actor_type: "Integration" as const,
          actor_id: Number(actor.id),
          bypass_mode: hardenFounderControlRoomMainReview ? "pull_request" as const : "always" as const,
        };
      }
      throw new Error(`GitHubProvider: unsupported bypass actor kind "${actor.kind}"`);
    });

    const { data: existing } = await this.octokit.repos.getRepoRulesets({ owner, repo, per_page: 100 });
    const reviewMatch = existing.find((ruleset) => ruleset.name === config.name);
    let preservedReviewRuleSnapshot: NonNullable<RulesetReadback["rules"]> = [];

    if (hardenFounderControlRoomMainReview && reviewMatch) {
      // The governance reconciler owns PR/review, CodeQL, force-push/deletion,
      // strict-status freshness, and legacy pre-merge deployment gates.
      // Required deployments are intentionally removed because FCR production
      // release authority is exact-current-main/post-merge. Other known live
      // security policy survives the topology split byte-for-byte.
      const { data: existingReviewReadback } = await this.octokit.repos.getRepoRuleset({
        owner,
        repo,
        ruleset_id: reviewMatch.id,
      });
      const existingReviewRules = Array.isArray(existingReviewReadback.rules)
        ? existingReviewReadback.rules
        : [];
      const unsupportedUnowned = existingReviewRules
        .map((rule) => String(rule.type ?? ""))
        .filter((type) => type && !FCR_REVIEW_OWNED_RULE_TYPES.has(type) && !FCR_REVIEW_PRESERVABLE_RULE_TYPES.has(type));
      if (unsupportedUnowned.length > 0) {
        throw new Error(
          `GitHubProvider: FCR review ruleset contains unowned rule types that cannot be safely preserved: ${unsupportedUnowned.sort().join(", ")}`,
        );
      }
      preservedReviewRuleSnapshot = existingReviewRules
        .filter((rule) => FCR_REVIEW_PRESERVABLE_RULE_TYPES.has(String(rule.type ?? "")))
        .map((rule) => ({
          type: String(rule.type ?? ""),
          ...("parameters" in rule && rule.parameters != null ? { parameters: structuredClone(rule.parameters) } : {}),
        }));
      reviewRules.push(...(preservedReviewRuleSnapshot as RepoRule[]));
    }

    const payload = {
      owner,
      repo,
      name: config.name,
      target: "branch" as const,
      enforcement: config.enforcement,
      bypass_actors: bypassActors,
      conditions: {
        ref_name: {
          include: config.targetRefs.map((ref) => `refs/heads/${ref}`),
          exclude: [],
        },
      },
      rules: reviewRules,
    };

    let freshnessComponent: NonNullable<RulesetResult["components"]>[number] | undefined;
    let reviewComponent: NonNullable<RulesetResult["components"]>[number] | undefined;

    if (hardenFounderControlRoomMainReview) {
      // Apply and verify the no-bypass freshness membrane FIRST. If any provider
      // call or readback fails, the review membrane is left untouched rather
      // than creating a transient weakening while migrating the topology.
      const freshnessName = fcrMainFreshnessRulesetName(config.name);
      const freshnessRules: RepoRule[] = [{
        type: "required_status_checks",
        parameters: {
          do_not_enforce_on_create: false,
          required_status_checks: config.requiredStatusCheckNames.map((context) => ({ context })),
          strict_required_status_checks_policy: true,
        },
      }];
      const freshnessPayload = {
        owner,
        repo,
        name: freshnessName,
        target: "branch" as const,
        enforcement: config.enforcement,
        bypass_actors: [],
        conditions: {
          ref_name: {
            include: config.targetRefs.map((ref) => `refs/heads/${ref}`),
            exclude: [],
          },
        },
        rules: freshnessRules,
      };
      const freshnessMatch = existing.find((ruleset) => ruleset.name === freshnessName);
      const { data: freshnessData } = freshnessMatch
        ? await this.octokit.repos.updateRepoRuleset({ ...freshnessPayload, ruleset_id: freshnessMatch.id })
        : await this.octokit.repos.createRepoRuleset(freshnessPayload);
      const { data: freshnessReadback } = await this.octokit.repos.getRepoRuleset({
        owner,
        repo,
        ruleset_id: freshnessData.id,
      }).catch((error: unknown) => {
        throw new Error(
          `GitHubProvider: FCR strict-freshness ruleset ${freshnessName} (${freshnessData.id}) was mutated but readback failed; reconciliation required before review mutation`,
          { cause: error },
        );
      });
      const freshnessErrors = fcrMainFreshnessRulesetReadbackErrors(
        config,
        freshnessName,
        freshnessReadback,
      );
      if (freshnessErrors.length > 0) {
        throw new Error(
          `GitHubProvider: FCR strict-freshness ruleset ${freshnessData.id} read-back mismatch: ${freshnessErrors.join("; ")}`,
        );
      }
      freshnessComponent = {
        purpose: "strict_freshness",
        id: String(freshnessData.id),
        name: freshnessData.name,
        enforcement: freshnessData.enforcement,
      };
    }

    const applyReviewMembrane = async () => {
      const { data } = reviewMatch
        ? await this.octokit.repos.updateRepoRuleset({ ...payload, ruleset_id: reviewMatch.id })
        : await this.octokit.repos.createRepoRuleset(payload);

      reviewComponent = {
        purpose: "review",
        id: String(data.id),
        name: data.name,
        enforcement: data.enforcement,
      };

      if (hardenFounderControlRoomMainReview) {
        const { data: readback } = await this.octokit.repos.getRepoRuleset({
          owner,
          repo,
          ruleset_id: data.id,
        });
        const errors = fcrMainReviewRulesetReadbackErrors(config, readback, preservedReviewRuleSnapshot);
        if (errors.length > 0) {
          throw new Error(`GitHubProvider: FCR review ruleset ${data.id} read-back mismatch: ${errors.join("; ")}`);
        }
      }
      return data;
    };

    const data = await applyReviewMembrane().catch((error: unknown) => {
      if (!freshnessComponent) throw error;
      const message = error instanceof Error ? error.message : String(error);
      const reviewMutation = reviewComponent
        ? `; mutated review ruleset ${reviewComponent.name} (${reviewComponent.id}) also requires reconciliation`
        : "";
      throw new Error(
        `GitHubProvider: FCR review membrane failed after verified strict-freshness ruleset ${freshnessComponent.name} (${freshnessComponent.id})${reviewMutation}: ${message}`,
        { cause: error },
      );
    });

    return {
      id: String(data.id),
      name: data.name,
      enforcement: data.enforcement,
      ...(freshnessComponent
        ? {
            components: [
              reviewComponent ?? {
                purpose: "review",
                id: String(data.id),
                name: data.name,
                enforcement: data.enforcement,
              },
              freshnessComponent,
            ],
          }
        : {}),
    };
  }
}

type RulesetReadback = {
  name?: string;
  enforcement?: string;
  bypass_actors?: Array<{
    actor_type?: string;
    actor_id?: number;
    bypass_mode?: string;
  }>;
  conditions?: {
    ref_name?: {
      include?: string[];
    };
  };
  rules?: Array<{
    type?: string;
    parameters?: Record<string, unknown>;
  }>;
};

function fcrMainRulesetConfigErrors(config: RulesetConfig): string[] {
  const errors: string[] = [];
  if (!config.requirePullRequest) errors.push("pull requests must be required");
  if (!Number.isInteger(config.requiredApprovingReviewCount) || config.requiredApprovingReviewCount < 0) {
    errors.push("approving review count must be a non-negative integer");
  }
  const requiredChecks = config.requiredStatusCheckNames.map((name) => name.trim());
  if (requiredChecks.length === 0) {
    errors.push("at least one required status check is required for the no-bypass freshness membrane");
  }
  if (requiredChecks.some((name) => name.length === 0)) {
    errors.push("required status check names must be non-empty");
  }
  if (new Set(requiredChecks).size !== requiredChecks.length) {
    errors.push("required status check names must be unique");
  }
  const bypassActors = config.bypassActors ?? [];
  if (
    bypassActors.length !== 1
    || bypassActors[0]?.kind !== "app"
    || !/^\d+$/.test(bypassActors[0].id.trim())
  ) {
    errors.push("exactly one numeric GitHub App bypass actor is required");
  }
  return errors;
}

function fcrMainFreshnessRulesetName(reviewRulesetName: string): string {
  return `${reviewRulesetName} [strict freshness]`;
}

function expectedBypassIdentities(config: RulesetConfig): string[] {
  return (config.bypassActors ?? [])
    .map((actor) => {
      if (actor.kind === "app") return `Integration:${Number(actor.id)}:pull_request`;
      return `unsupported:${actor.kind}:${actor.id}`;
    })
    .sort();
}

function observedBypassIdentities(readback: RulesetReadback): string[] {
  return (readback.bypass_actors ?? [])
    .map((actor) => `${String(actor.actor_type ?? "")}:${Number(actor.actor_id)}:${String(actor.bypass_mode ?? "")}`)
    .sort();
}

function observedStatusCheckNames(readback: RulesetReadback): string[] {
  const rules = Array.isArray(readback.rules) ? readback.rules : [];
  const statusChecks = rules.find((rule) => rule.type === "required_status_checks");
  const statusParameters = statusChecks?.parameters ?? {};
  return (Array.isArray(statusParameters.required_status_checks)
    ? statusParameters.required_status_checks
        .map((entry) => entry && typeof entry === "object" && "context" in entry
          ? String((entry as { context?: unknown }).context ?? "").trim()
          : "")
        .filter(Boolean)
    : [])
    .sort();
}

function stableRuleJson(value: unknown): string {
  const normalize = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(normalize);
    if (input && typeof input === "object") {
      return Object.fromEntries(
        Object.entries(input as Record<string, unknown>)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, nested]) => [key, normalize(nested)]),
      );
    }
    return input;
  };
  return JSON.stringify(normalize(value));
}

function fcrMainReviewRulesetReadbackErrors(
  config: RulesetConfig,
  value: unknown,
  preservedRules: NonNullable<RulesetReadback["rules"]> = [],
): string[] {
  const readback = (value && typeof value === "object" && !Array.isArray(value))
    ? value as RulesetReadback
    : {};
  const errors: string[] = [];
  if (readback.name !== config.name) errors.push("ruleset name did not round-trip");
  if (readback.enforcement !== config.enforcement) errors.push("ruleset enforcement did not round-trip");

  const observedTargets = readback.conditions?.ref_name?.include ?? [];
  for (const target of config.targetRefs) {
    const qualified = `refs/heads/${target}`;
    if (!observedTargets.includes(qualified)) errors.push(`provider read-back is missing requested target: ${qualified}`);
  }

  const expectedBypasses = expectedBypassIdentities(config);
  const observedBypasses = observedBypassIdentities(readback);
  if (JSON.stringify(observedBypasses) !== JSON.stringify(expectedBypasses)) {
    errors.push("provider read-back bypass actors do not match the requested policy");
  }

  const rules = Array.isArray(readback.rules) ? readback.rules : [];
  const pullRequest = rules.find((rule) => rule.type === "pull_request");
  const pullParameters = pullRequest?.parameters ?? {};
  const requireNativeHumanReview = config.requiredApprovingReviewCount > 0;
  if (!pullRequest) errors.push("pull request rule is missing");
  if (pullParameters.required_approving_review_count !== config.requiredApprovingReviewCount) {
    errors.push("approving review count does not match requested policy");
  }
  if (pullParameters.dismiss_stale_reviews_on_push !== true) errors.push("stale approvals are not dismissed on push");
  if (pullParameters.require_code_owner_review !== requireNativeHumanReview) {
    errors.push("Code Owner review requirement does not match the requested native-review phase");
  }
  if (pullParameters.require_last_push_approval !== requireNativeHumanReview) {
    errors.push("last-push approval requirement does not match the requested native-review phase");
  }
  if (pullParameters.required_review_thread_resolution !== true) errors.push("review-thread resolution is not required");
  if (rules.some((rule) => rule.type === "required_status_checks")) {
    errors.push("review membrane must not own bypassable required-status freshness");
  }

  const codeScanningRules = rules.filter((rule) => rule.type === "code_scanning");
  if (codeScanningRules.length !== 1) {
    errors.push("review membrane must contain exactly one CodeQL code-scanning rule");
  } else {
    const codeScanningTools = Array.isArray(codeScanningRules[0]?.parameters?.code_scanning_tools)
      ? codeScanningRules[0].parameters.code_scanning_tools
      : [];
    const exactCodeQL = codeScanningTools.length === 1
      && codeScanningTools[0]
      && typeof codeScanningTools[0] === "object"
      && (codeScanningTools[0] as { tool?: unknown }).tool === FCR_CODE_SCANNING_TOOL
      && (codeScanningTools[0] as { security_alerts_threshold?: unknown }).security_alerts_threshold
        === FCR_CODE_SCANNING_SECURITY_THRESHOLD
      && (codeScanningTools[0] as { alerts_threshold?: unknown }).alerts_threshold
        === FCR_CODE_SCANNING_ALERTS_THRESHOLD;
    if (!exactCodeQL) errors.push("CodeQL code-scanning thresholds do not match the constitutional floor");
  }

  if (config.blockForcePushes && !rules.some((rule) => rule.type === "non_fast_forward")) {
    errors.push("force-push protection is missing");
  }
  if (config.blockDeletion && !rules.some((rule) => rule.type === "deletion")) {
    errors.push("deletion protection is missing");
  }

  for (const preserved of preservedRules) {
    const preservedType = String(preserved.type ?? "");
    const matches = rules.filter((rule) => rule.type === preservedType);
    if (matches.length !== 1) {
      errors.push(`preserved review rule ${preservedType} did not round-trip exactly once`);
      continue;
    }
    if (stableRuleJson(matches[0]?.parameters ?? {}) !== stableRuleJson(preserved.parameters ?? {})) {
      errors.push(`preserved review rule ${preservedType} parameters changed during reconciliation`);
    }
  }

  const expectedRuleTypes = [
    "pull_request",
    "code_scanning",
    ...(config.blockForcePushes ? ["non_fast_forward"] : []),
    ...(config.blockDeletion ? ["deletion"] : []),
    ...preservedRules.map((rule) => String(rule.type ?? "")).filter(Boolean),
  ].sort();
  const observedRuleTypes = rules.map((rule) => String(rule.type ?? "")).filter(Boolean).sort();
  if (JSON.stringify(observedRuleTypes) !== JSON.stringify(expectedRuleTypes)) {
    errors.push("review membrane contains unexpected or missing rule types");
  }
  return errors;
}

function fcrMainFreshnessRulesetReadbackErrors(
  config: RulesetConfig,
  expectedName: string,
  value: unknown,
): string[] {
  const readback = (value && typeof value === "object" && !Array.isArray(value))
    ? value as RulesetReadback
    : {};
  const errors: string[] = [];
  if (readback.name !== expectedName) errors.push("freshness ruleset name did not round-trip");
  if (readback.enforcement !== config.enforcement) errors.push("freshness enforcement did not round-trip");

  const observedTargets = readback.conditions?.ref_name?.include ?? [];
  for (const target of config.targetRefs) {
    const qualified = `refs/heads/${target}`;
    if (!observedTargets.includes(qualified)) {
      errors.push(`freshness provider read-back is missing requested target: ${qualified}`);
    }
  }

  if (observedBypassIdentities(readback).length !== 0) {
    errors.push("strict freshness ruleset must have zero bypass actors");
  }

  const rules = Array.isArray(readback.rules) ? readback.rules : [];
  const statusRules = rules.filter((rule) => rule.type === "required_status_checks");
  if (statusRules.length !== 1) errors.push("strict freshness ruleset must contain exactly one required-status rule");
  const statusParameters = statusRules[0]?.parameters ?? {};
  if (statusParameters.strict_required_status_checks_policy !== true) {
    errors.push("strict freshness required status checks are not strict");
  }
  const expectedChecks = config.requiredStatusCheckNames.map((name) => name.trim()).sort();
  const observedChecks = observedStatusCheckNames(readback);
  if (JSON.stringify(observedChecks) !== JSON.stringify(expectedChecks)) {
    errors.push("strict freshness required status checks do not exactly match the requested policy");
  }
  const unexpectedRuleTypes = rules
    .map((rule) => String(rule.type ?? ""))
    .filter((type) => type !== "required_status_checks");
  if (unexpectedRuleTypes.length > 0) {
    errors.push(`strict freshness ruleset contains unexpected rules: ${unexpectedRuleTypes.join(", ")}`);
  }
  return errors;
}

function extractSingleReviewReceiptHash(body: string | null | undefined): string | undefined {
  if (typeof body !== "string") return undefined;
  const matches = [...body.matchAll(/(?:^|\n)Review-Receipt:\s*([0-9a-f]{64})(?=\s|$)/gi)];
  if (matches.length !== 1) return undefined;
  return matches[0]?.[1]?.toLowerCase();
}

function mapReviewState(state: string): ReviewSignalState {
  switch (state.toUpperCase()) {
    case "APPROVED":
      return "approved";
    case "CHANGES_REQUESTED":
      return "changes_requested";
    case "COMMENTED":
      return "commented";
    case "DISMISSED":
      return "dismissed";
    case "PENDING":
      return "pending";
    default:
      return "unknown";
  }
}

function mapCheckStatus(
  status: string,
  conclusion: string | null,
): VerificationSignalStatus {
  if (status === "queued" || status === "requested" || status === "waiting") {
    return "queued";
  }
  if (status === "in_progress" || status === "pending") return "running";
  if (status !== "completed") return "unknown";

  switch (conclusion) {
    case "success":
    case "neutral":
      return "passed";
    case "skipped":
      return "skipped";
    case "cancelled":
    case "stale":
      return "cancelled";
    case "failure":
    case "timed_out":
    case "action_required":
    case "startup_failure":
      return "failed";
    default:
      return "unknown";
  }
}

function mapFileStatus(status: string): DiffFile["status"] {
  switch (status) {
    case "added":
      return "added";
    case "removed":
      return "removed";
    case "renamed":
      return "renamed";
    default:
      return "modified";
  }
}