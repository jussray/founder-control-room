# Portfolio release candidate and isolated hotfixes

The files in `releases/` are candidate release records, **not approval to deploy**.

## Reconcile a revision
Verify the local clone's origin URL against `release-policy/repositories.json` before fetching. Use full relevant history and run:

```sh
python scripts/find_release_commit.py --repo ../StoryEngine --commit cd0b9be --requires 7dbfecd --requires 645d929 --requires 85e325d --requires 87f519d
```

Exit 0 means approved-history ancestry passed; exit 1 means a valid ancestry failure; exit 2 means audit error. Neither success nor ancestry proves behavior or compatibility.

## Single-repository hotfix

1. Copy the **previous approved manifest** to a new release file. Never edit an existing published manifest.
2. Increment the portfolio release version and update exactly one repository commit pin. Keep the other two pin objects unchanged.
3. Verify pin isolation with:

```sh
python scripts/validate_portfolio_hotfix.py --previous releases/portfolio-v0.1.0.json --candidate releases/portfolio-v0.1.1.json --changed storyengine
```

4. Validate the new manifest against the trusted schema and repository allowlist.
5. Run the required repository, peer-contract, integration, and security regression suites on the exact tuple.
6. Bind evidence to manifest SHA-256, validator revision, test inventory, and run identity.
7. Obtain explicit approval before publishing, merging, or deploying.

**Fail closed:** No automatic publication is wired. The compatibility workflow now runs the pinned repository suites, exact peer checks, federation checks, and evidence gates. Passing individual suites does not authorize promotion; unresolved peer conflicts and missing runtime integration evidence remain blocking. Do not remove the gate just to turn CI green. PR candidate commits not on approved main require a separately approved maintenance-branch policy. Database and external state rollbacks require independent review.

## Coordinated peer reconciliation (observed 2026-12-11)

The frozen `portfolio-v0.1.0` tuple remains unchanged. [Compatibility run 48914639187](https://github.com/jussray/founder-control-room/actions/runs/48914639187) passed the individual product suites and federation-boundary checks but failed exact peer compatibility.

- StoryEngine `cd0b9be794d7b1a1b682e1c457aa632f27a2112a` declares Chief `fabc221`; the selected Chief is `68f5cdb5c63a81531d8c877add50735cfbb389ff`.
- Chief declares StoryEngine `26b1c34`; both declarations also remain on the inspected current main branches. The historical targets resolve to `fabc221920d9dbe4c1db068384ca71dad64a32cf` and `26b1c34ae7c97c5d1b66a23d6345b3965cfcdc1f`, respectively. Neither historical target returned the required peer manifest on an exact-ref read. Rolling back to those targets is not a valid compatibility repair.

Do not repeatedly change mutually referential commit pins, interpret a prefix mismatch as compatibility, or overwrite the approved release manifest. A coordinated multi-repository candidate is not a single-repository hotfix. It needs a separately reviewed compatibility design (for example, a versioned interface contract and an immutable coordinator-owned exact tuple), explicit approval of any policy change, preservation of recovery ancestry, and fresh exact-tuple source, peer, integration, security and runtime evidence. Until that design and tuple are approved, keep the current candidate blocked. This note grants no new release authority.
