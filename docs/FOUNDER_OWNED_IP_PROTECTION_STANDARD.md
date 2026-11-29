# Founder-Owned Intellectual Property Protection Standard

**Status:** Proposed; founder review required  
**Authority:** Founder Control Room (FCR) governance source  
**Applies to:** Juss & Co. standalone products, agents, repositories, integrations, and AI-provider workflows  
**Version:** 1.0

## Governing rule

Juss & Co. retains ownership of intellectual property it owns or validly creates, subject to third-party rights, applicable law, and the actual agreements governing each contribution. Using an AI provider, application, model, SDK, or connected agent does not by itself establish that the provider owns the founder's pre-existing work. This standard does not create legal rights that do not otherwise exist and is not a substitute for reviewing provider terms, employment/contractor assignments, open-source licenses, or other third-party agreements.

**Default:** access is purpose-limited, least-privilege, and revocable. No agent or provider receives broader rights merely because it can technically access material.

## Six mandatory controls

### 1. Ownership and provenance
- Maintain provenance for founder-supplied materials, original code, designs, brand assets, datasets, prompts, workflows, and generated deliverables.
- Preserve repository history, authorship records, licenses, notices, and third-party attributions.
- Do not represent AI output as automatically exclusive, registrable, or free of third-party rights.
- Any assignment or transfer of IP requires a separate, explicit, recorded agreement approved by the founder.

### 2. Explicit licensing and permission boundaries
- Every integration must declare the specific purpose, data categories, operations, duration, and recipient for which access is granted.
- Permission to process data for a requested task is not permission to publish, sell, sublicense, train on, or reuse it for unrelated purposes.
- No implied sublicensing, redistribution, public release, or cross-product reuse.
- Permissions must be revocable where technically and contractually possible; revocation must stop future access and be recorded.

### 3. AI training and provider data use
- Before sending proprietary or confidential material to an AI provider, record the provider, product/plan, applicable terms URL and review date, retention/training settings, data region where known, and approved data classification.
- Prefer enterprise/API or other contractual configurations with suitable data-use commitments for confidential workloads.
- Consumer-plan privacy controls must not be assumed to equal contractual no-training or confidentiality guarantees.
- Do not submit secrets, credentials, regulated personal data, or highly confidential source material to a provider unless an approved, documented data path permits it.
- Provider terms and settings must be re-reviewed when they change; unknown terms or unknown training status mean the data path is not approved for confidential material.

### 4. Confidentiality and data isolation
- Classify data as Public, Internal, Confidential, or Restricted.
- Enforce product, tenant, user, and environment boundaries server-side; do not rely on UI hiding or client-supplied identity.
- Use least-privilege credentials, secret references, encryption in transit and at rest where supported, and auditable access.
- Do not share memory, prompts, files, embeddings, logs, or provider credentials across standalone products unless an explicit, scoped contract authorizes the flow.
- Minimize logs and redact secrets and sensitive content from telemetry and support artifacts.

### 5. Portability, export, and continuity
- Provide documented export paths for founder-owned content and project data in practical, machine-readable formats where feasible.
- Preserve source repositories, canonical assets, schemas, prompts, configuration, and provenance independently of any one model/provider.
- Avoid proprietary dependencies where a portable alternative is practical; document unavoidable lock-in.
- Provider termination or account loss must not silently erase the authoritative source of founder-owned work.

### 6. Auditability and enforcement
- Maintain an integration register with owner, purpose, data classification, provider, permissions, terms review, retention/training posture, and revocation path.
- Record access grants, approvals, exports, permission changes, and consequential provider actions with timestamps and actor identity; never log secret values.
- Fail closed when identity, scope, consent, provider posture, or provenance cannot be verified.
- Run focused automated checks for secret leakage, cross-tenant access, unauthorized outbound data flows, and missing integration metadata.
- Treat tests and checked-in policy as source evidence only. Production claims require exact-head CI, Playwright for browser flows, and provider/runtime readback.

## Required integration record

Each AI or third-party integration must document:
1. System and accountable owner
2. Business purpose and allowed operations
3. Data classifications and fields transmitted
4. Provider, product tier, terms URL, review date, and applicable data-use commitments
5. Training/retention settings and evidence source
6. Credential scope and storage location (reference only, never the value)
7. Tenant/product isolation boundary
8. Export and portability procedure
9. Revocation and incident-response procedure
10. Tests and latest runtime evidence

## Enforcement and rollout

- FCR is the governance registry and review surface; it does not silently become the owner of another standalone product's runtime or credentials.
- Chief AI Machine may inspect, diagnose, and propose. It cannot grant itself permission or execute a write solely from this standard.
- PromptOS may supply versioned policy/method metadata. It cannot independently grant provider access.
- SolContinuity may retain provenance and decision history within its approved scope. It cannot expand access or transfer authority.
- Each standalone product enforces its own server-side boundary and keeps its own data, credentials, and operational authority.
- Adoption proceeds by inventory, threat review, implementation, tests, and independent verification. Existing integrations remain **UNVERIFIED** until evidence is collected; this document alone does not certify them.

## Change control

Changes to this standard require a reviewed pull request and explicit founder approval. No automatic merge, deployment, provider-setting change, data deletion, credential rotation, or publication is authorized by this document.

## Public distribution and creator-rights review

- Maintain a private evidence register for discovered external listings and reproductions: source URL, commit or blob SHA, observed date, matching scope, license in effect, and independent evidence of authorization or use when available. Public discovery is not proof of private-conversation access, infringement, commercial revenue, or installation.
- Prefer private source repositories for confidential first-party implementation; publish only approved portfolio material, release artifacts, or explicitly licensed integrations. Review deployment and collaboration dependencies before any visibility change. Existing grants and third-party licenses must remain intact.
- Restrict model-training crawlers on owned web properties where supported; preserve approved search and agent access and validate settings and runtime independently. Cloudflare controls do not protect github.com or retract previously distributed copies.
- Request attribution, aggregate distribution metrics, permission history, licensing and partnership discussions through approved channels. Obtain separate approval for legal notices, disclosure, changes to public visibility, or commercial agreements. Do not assert theft or demand payment without evidence and applicable rights.

### Medusa decision-assurance boundary
Medusa is a standalone evidence and decision-assurance application; Red Team is one skill within it. Route consequential IP decisions through approved, redacted evidence review before action. Protect Me 2 supplies advisory digest-match metadata; Aegis reviews authorized remediation; Sarissa supplies offline exposure analysis; Model One addresses identity privacy. Medusa evaluates evidence sufficiency and decision risk, never grants approval. FCR records separate founder authority. Keep confidential source out of external AI providers and do not equate provider flags, matching hashes, or advisory verdicts with legal permission. This is a manual integration contract until runtime connections are independently verified.

### Hosted application welcome and signup boundary
Every approved customer-facing product, whether hosted directly or through a no-code/vibe-coding platform, must have its own branded public welcome page and appropriate sign-in, signup, or explicitly approved guest entry. Discover the actual host and repository relationship before changing code; do not assume a repository deployment updates a builder-hosted application. Preserve existing accounts, public marketing, age-appropriate onboarding, and intentional guest flows. Do not expose confidential implementation, prompts, environment values, admin screens, customer data, private evidence, or internal API details in public pages or client bundles. Use host-supported authentication and server-side authorization for sensitive routes, functions, and data; client-side redirects are not security boundaries. Verify anonymous direct requests fail closed, authorized users retain expected access, logout and account recovery work, and production uses the intended revision. Never treat a login page as protection against copying public source or client-side code. Record host, revision, scope, and test receipts privately. ProofPrint may compare owner-approved artifacts offline; similarity is not proof of ownership. No covert tracking, cross-site fingerprints, automatic external disclosure, plan upgrade, or visibility change is authorized by this standard.
