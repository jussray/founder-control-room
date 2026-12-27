// Scope: source contract metadata only. This does not import, execute or deploy guardian code.
// Exact source snapshots are not current CI, runtime proof, or an authority grant.
export const GUARDIAN_CONTRACTS = [
  {
    "id": "zeus",
    "name": "Zeus",
    "repository": "jussray/Zeus-",
    "sourceCommit": "0e2d6f438cc727eda1627f8c540028cf23d56006",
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
    "sourceCommit": "e14f346bb000a0ed671eba1a67ceb0d197ee8c1c",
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
    "sourceCommit": "203a0755e7f9bad20971bc1622c96299f1ee2663",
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
    "sourceCommit": "11bdbea88b1cac0eeb80097bfdc8fca281c9a6fc",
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
    "sourceCommit": "3316270ea2c1c4d0e6737490543f99c0ae113f30",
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
    "sourceCommit": "791b21e27da9c6f7ba7d42f1e96fcc69e7d78b09",
    "capability": "Observation receipt persistence and readback",
    "exports": "createPrivateObservationService / createStagingHandler",
    "requirements": "Private service authentication, nonce/key registry, D1 persistence and immutable readback; no direct FCR access or migration.",
    "sourceFiles": [
      {
        "path": "src/private-service.mjs",
        "blobSha": "1e48c481ac6246d2f34d654269b5908ca33c1075"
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
    sourceObservedAt:'2026-12-27T06:20:10.000Z' as const,
    executionAuthorized:false as const, entries:GUARDIAN_CONTRACTS.map(entry=>({ ...entry,sourceFiles:entry.sourceFiles.map(file=>({...file})) }))};
}
