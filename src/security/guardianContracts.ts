// Scope: source contract metadata only. This does not import, execute or deploy guardian code.
// Exact source snapshots are not current CI, runtime proof, or an authority grant.
export const GUARDIAN_CONTRACTS = [
  {
    "id": "zeus",
    "name": "Zeus",
    "repository": "jussray/Zeus-",
    "sourceCommit": "0a3db9b0452944482cc33eeab1d333deea4606cc",
    "capability": "Scoped approval and authorization receipts",
    "exports": "mintScopedApproval / issueScopedReceipt",
    "requirements": "Trusted actor, tenant/project/resource/action scope, durable nonce/receipt, key verification; no mint or issue from FCR posture.",
    "sourceFiles": [
      {
        "path": "src/authorization-v2.mjs",
        "blobSha": "cdf89d4ddce589187f678a8458fa05a2255e85f5"
      },
      {
        "path": "src/staging-worker.mjs",
        "blobSha": "8e7cea7be85b8a5ff31084f7ecfb8044f5873800"
      }
    ],
    "evidenceState": "source_contract_only",
    "runtimeEvidence": "unknown",
    "executionAuthorized": false,
    "providerWritesAllowed": false
  },
  {
    "id": "poseidon",
    "name": "Poseidon",
    "repository": "jussray/Poseidon",
    "sourceCommit": "d503fd819fa547c3a832ede13d937a0c86f2daf3",
    "capability": "Host-scoped edge verification",
    "exports": "createVerifier / configurationWitnessVerified / routeWitnessVerified",
    "requirements": "Enrolled hostname and read-only independent provider witnesses; no WAF mutations from posture.",
    "sourceFiles": [
      {
        "path": "src/verify.mjs",
        "blobSha": "a43390a59fa740df1312b139981a0f784c19c672"
      },
      {
        "path": "src/labyrinth.mjs",
        "blobSha": "08f47208608b7e32254042cf84b56d454380c028"
      }
    ],
    "evidenceState": "source_contract_only",
    "runtimeEvidence": "unknown",
    "executionAuthorized": false,
    "providerWritesAllowed": false
  },
  {
    "id": "hades",
    "name": "Hades",
    "repository": "jussray/Hades",
    "sourceCommit": "47e56b0aa80cd3f8f9578d908ea8e34c15bda171",
    "capability": "Observation-only L0 scrutiny",
    "exports": "observe / PrivateAthenaClient",
    "requirements": "Authenticated producer, pinned Medusa evidence, non-executable signed receipt; no provider writes.",
    "sourceFiles": [
      {
        "path": "src/observe.py",
        "blobSha": "5072b275c572840127e867687a63d0b0624f98cb"
      },
      {
        "path": "src/athena_private_client.py",
        "blobSha": "98495f628c661001e10b7c06e9f40725791b7399"
      }
    ],
    "evidenceState": "source_contract_only",
    "runtimeEvidence": "unknown",
    "executionAuthorized": false,
    "providerWritesAllowed": false
  },
  {
    "id": "persephone",
    "name": "Persephone",
    "repository": "jussray/Persephone",
    "sourceCommit": "dcba42078141995eb2060dabfcb0e596b40e47a5",
    "capability": "Governed quarantine and recovery",
    "exports": "canAccess / recover",
    "requirements": "Only scoped canAccess reasoning in a local fixture. Recovery requires scoped approval, provider readback, signed outcome and stable-state CAS.",
    "sourceFiles": [
      {
        "path": "src/d1-recovery-store.mjs",
        "blobSha": "0c34bc766934de76e57ea0c1e1bed86519eab5ae"
      },
      {
        "path": "src/recovery.mjs",
        "blobSha": "b17c349b7c968b6add748ec052814335975ef1df"
      }
    ],
    "evidenceState": "source_contract_only",
    "runtimeEvidence": "unknown",
    "executionAuthorized": false,
    "providerWritesAllowed": false
  },
  {
    "id": "hermes",
    "name": "Hermes",
    "repository": "jussray/Hermes-",
    "sourceCommit": "bd95b9b0ca16699d95f087f40218411e077d83cc",
    "capability": "Tenant-scoped receipt delivery verification",
    "exports": "createReceiver / createD1Inbox",
    "requirements": "Authenticated recipient route, signed readback and replay-safe persistence; no actual dispatch or delivery initiated.",
    "sourceFiles": [
      {
        "path": "src/d1-store.mjs",
        "blobSha": "7c03a1c54c6b59087aef4f38e8213cbb1b02cab7"
      },
      {
        "path": "src/receiver.mjs",
        "blobSha": "3ee4303832d21089c324892e2a268ca99b02bc57"
      }
    ],
    "evidenceState": "source_contract_only",
    "runtimeEvidence": "unknown",
    "executionAuthorized": false,
    "providerWritesAllowed": false
  },
  {
    "id": "athena",
    "name": "Athena",
    "repository": "jussray/Athena",
    "sourceCommit": "0dabd8eec21f8d8f49c8f807f9ec3d865a610961",
    "capability": "Observation receipt persistence and readback",
    "exports": "createPrivateObservationService / createStagingHandler",
    "requirements": "Private service authentication, nonce/key registry, D1 persistence and immutable readback; no direct FCR access or migration.",
    "sourceFiles": [
      {
        "path": "src/private-service.mjs",
        "blobSha": "a73e347f7b60a98910cd697ff2aca1f02abf3fff"
      },
      {
        "path": "src/staging-worker.mjs",
        "blobSha": "1318e38e0b07cd5a88ebd57c97488fee168b5d54"
      }
    ],
    "evidenceState": "source_contract_only",
    "runtimeEvidence": "unknown",
    "executionAuthorized": false,
    "providerWritesAllowed": false
  }
] as const;

export function guardianContractDirectory() {
  return {contract:'juss/guardian-source-directory@v1' as const, sourceEvidenceOnly:true as const,
    executionAuthorized:false as const, entries:GUARDIAN_CONTRACTS.map(entry=>({ ...entry,sourceFiles:entry.sourceFiles.map(file=>({...file})) }))};
}
