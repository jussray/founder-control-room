# FCR Historical CI Baseline Inventory

**Classification:** NON-AUTHORIZING INVENTORY ONLY  
**Prepared:** 2027-01-01  
**Repository:** `jussray/founder-control-room`  
**Inventory target SHA:** `a06ece307a179e7a8d39b38b612541befbcbc20f`  
**Previously ratified terminal tip:** `772e674f41371bc803fc17c42a2cbe6e25128fb3`

## Scope and evidence

This inventory records the exact result of the Main Release Provenance workflow. It does not assert that any historical commit passed CI, and it does not ratify, waive, backfill, or reinterpret historical evidence.

- Workflow run: `53084531134`
- Downloaded workflow artifact ID: `18379960411`
- Original artifact ZIP SHA-256: `b02c813f48beee3a37d043fc4815fae2a15835558241afda28dac53fc422f344`
- Original artifact members: `main-release-provenance.json`, `historical-recovery-sweep.json`, `historical-recovery-batch-0.json`, `historical-recovery-batch-25.json`
- The sweep reports `complete=true`, `observed=43`, `totalBlockers=43`, and `historical_ci_missing=43`.
- Every record has `ciRuns=[]` and `provenanceRuns=[]` in the provider artifact.
- The provenance result is `ok=false`, reason `unreviewed_first_parent_successor`, trusted-run reason `missing_trusted_direct_main_provenance_receipt`.
- `historicalProvenanceRelabeled=false`, `mergeAuthorityGranted=false`, and `deployAuthorityGranted=false`.

**Interpretation:** these are 43 first-parent successor commits for which the current provenance workflow did not find a trusted direct-main provenance receipt. Missing receipts are not proof that tests failed, and they are not proof that tests passed. The honest state remains `historical_ci_missing`.

## Commit identity inventory

The SHA, tree, parent and changed-path count below are taken from the workflow's two batch artifacts. The full exact changed-path arrays remain in the referenced source artifact; this table does not replace them.

| # | Commit SHA | Tree SHA | Parent SHA | Changed paths |
|---:|---|---|---|---:|
| 1 | `b1c6cafe8eb25f19e9c6e75f2f13eec3b389ecc3` | `f627769fd80eb0e941e3835d4482999f68aa8ac2` | `1e1ca29755632010bcf9762df6c22b495b610194` | 1 |
| 2 | `53aa846b9b2700b915329434a6d849c0b545b5f3` | `caf9c9ee799d08abe93b2a24106489ab96cbeaf9` | `b1c6cafe8eb25f19e9c6e75f2f13eec3b389ecc3` | 1 |
| 3 | `b8878b465c14c60c150ed2d1ab3cb039b1056925` | `83658d8c9bcd879ae8e6135b57791b6b3947e3eb` | `53aa846b9b2700b915329434a6d849c0b545b5f3` | 1 |
| 4 | `8adf49e8f47ff258a527e9b7ca2aa172ad70c789` | `f39326fdb800db537aad7360b1133761f7d8c0b9` | `b8878b465c14c60c150ed2d1ab3cb039b1056925` | 1 |
| 5 | `c94395b8428f8a384c60054c26039e3162c753ea` | `1ceb32ef5359e4eb89781965dc95b9b4dd0fe155` | `6d67e3a25b8c06f3a215ab5609b7cf0734988b2e` | 11 |
| 6 | `35f61ac6d5c82a1f9cd1b9995f7ba5333eb02600` | `82a47d3fca62ea916f962edb4a4d8deac6767625` | `c94395b8428f8a384c60054c26039e3162c753ea` | 1 |
| 7 | `f45b28e39b5f1157cc448baa8a3107f81113b761` | `942aa064a1368abfc6043e2d8358ce93687b519a` | `35f61ac6d5c82a1f9cd1b9995f7ba5333eb02600` | 1 |
| 8 | `2b2f0331ab8c34cde3366af32890529a8789b2be` | `7ff98670b2bc7e89e81f302ce510bad5bc6339e5` | `f45b28e39b5f1157cc448baa8a3107f81113b761` | 1 |
| 9 | `24b966b0a1c8abd3b5192fbc1ae8a1206bc08f3c` | `66b5994dbd0bdc28334e76321a2566b6592f4fae` | `2b2f0331ab8c34cde3366af32890529a8789b2be` | 1 |
| 10 | `ae36ee77b8d4dccd40d1518609899d11a5ec5a8e` | `a49fadb98402ccbdbb61659497ddd9f2aec6433e` | `2a829d4cf302ae71e363ce0ac80bc2435ec3a832` | 5 |
| 11 | `73267eec6f851fa8360c06454b4183c16aafed28` | `edc8ec69beaa26a615f9ecc5248458096d84aa23` | `8e3b1913a2edec8aeb26bebeabc2a614ac343e3e` | 3 |
| 12 | `cff71a44d22d632ec0d3a1788f980e5964b0ffc5` | `7208b7867b2e82795c00df80668869a30f27f126` | `30b41fbee891d7df1892b85df162e5d78f57304b` | 1 |
| 13 | `ac1ce474c106069ac49a7e793fb3f248bb0fab24` | `a9bb43e87c23287c4332a5596054e144d15ad70b` | `cff71a44d22d632ec0d3a1788f980e5964b0ffc5` | 1 |
| 14 | `6fee6ee662b4bd8b20b5f801111e70204547fb66` | `a9aea50afc5778e31c9c888cad04932d53e36e70` | `ac1ce474c106069ac49a7e793fb3f248bb0fab24` | 1 |
| 15 | `b7726e36fbebd416276bf17318b40423f2ddfab9` | `1cf32478b4bbedf157042d298efcb0e977eab86e` | `6fee6ee662b4bd8b20b5f801111e70204547fb66` | 1 |
| 16 | `ced391f42d1fa50c14365c706fc74ee35ec6e60c` | `e80eab770102d20e203d8fb63de72dc18054d117` | `b7726e36fbebd416276bf17318b40423f2ddfab9` | 1 |
| 17 | `7540d39b9bf3cb48cbd3fc9b451e73abfabd7156` | `78f2c5107fcd45e7ee815272c8b3e36819b1e77b` | `12f422e80e8337cab74b015398e6a8f15391beeb` | 83 |
| 18 | `f58bf95569d2ab3a9c058c1ecd3af2499cf42313` | `1fbf29f10c02d94dbcc808cd5e569a18f77ab8fe` | `7540d39b9bf3cb48cbd3fc9b451e73abfabd7156` | 2 |
| 19 | `3f0f51a69ef16c1e320bc89f3961d2ec209e3c4b` | `b2077b41026798ac08f58424d4a04197c0082c90` | `f58bf95569d2ab3a9c058c1ecd3af2499cf42313` | 11 |
| 20 | `6ce2b41bbbf224adfa8f24eb940e28a90cad09c6` | `3657769fe7500969b3f54e07831e6c0aaba373f9` | `3f0f51a69ef16c1e320bc89f3961d2ec209e3c4b` | 1 |
| 21 | `a36f4d79238b6415af58d365307574b5b27782f0` | `198a8609a08438e2984240cd2574adf3e84cc2eb` | `5a39b4cf05a42bb252a59b05e34397e56923145c` | 5 |
| 22 | `1ce0a30f6b001eb7e3e2d9d6b206f388176fcf9a` | `974bd90cbedb3ebf74ee9fe08b83812a0f12e059` | `4488c0cda2025195a6e07c4cac3b7bfdb690f938` | 1 |
| 23 | `95052bd269a2b24c021e1d97bb499e4e203b1c5f` | `c8dff87f58358f53dbf78372e44a9edb565ed794` | `1ce0a30f6b001eb7e3e2d9d6b206f388176fcf9a` | 1 |
| 24 | `aaa336a80abbe89302dc849b20b2e8271dd803f9` | `155ed41e92e8811a2f4e64223c14a0ec8681deeb` | `95052bd269a2b24c021e1d97bb499e4e203b1c5f` | 1 |
| 25 | `a976c876d04b396db7cc55e77909ec3373bef714` | `d85e7c28e04694ad2e521fbac4fb89e58a53d3cc` | `aaa336a80abbe89302dc849b20b2e8271dd803f9` | 1 |
| 26 | `ea06a4d0a5f806d03e1df3e15a97973623e54582` | `cdb8954ee67d7afa4d7b9cb6892370f9c2c53af9` | `9dae3fbb55eca9c762782bb0a1b9bb0eaef325f7` | 6 |
| 27 | `bc35172cd52cf7d908cd52d4d0c8c0f753c867a9` | `bd2124c4534110ddcadc343391764ea96d826a7a` | `e898bd916c4337ec5c2477abfb3a13fbaf7afca6` | 4 |
| 28 | `264a558058a476f71e70c203794b7211cebf9a8e` | `09a858d54c0c49ff01ca671777703127249d8625` | `bc35172cd52cf7d908cd52d4d0c8c0f753c867a9` | 1 |
| 29 | `27163a1a38d26eebc1c573119e37bc25cbb80f39` | `45fdf8561372cf9b18e7bf75a87157c0fdd4dd04` | `264a558058a476f71e70c203794b7211cebf9a8e` | 1 |
| 30 | `ecd1cfb5d028e3a7a6196eb973d17fae7aa05958` | `57939d1848947aa0e922016f7ee6bb9d5a7bda3e` | `27163a1a38d26eebc1c573119e37bc25cbb80f39` | 1 |
| 31 | `77aaff0c9395ee4ce232dc2fcb7559298dac7b8b` | `11d8edc8f21965050fe52f09dd243e711b1777ac` | `ecd1cfb5d028e3a7a6196eb973d17fae7aa05958` | 1 |
| 32 | `005b2843359221235010cd2328f420290a7d7b3f` | `a794d2bba4513eabc1a2cc6f69d3dd66e5b7fceb` | `77aaff0c9395ee4ce232dc2fcb7559298dac7b8b` | 1 |
| 33 | `8d956bfe0ff3175e54413fb81ce1c1fe67ff7f05` | `01655d654dbc01fd2331ad7ee19e5f8f5262042b` | `005b2843359221235010cd2328f420290a7d7b3f` | 1 |
| 34 | `f0675a149d8ccc57b01022ed438afa49d248e6dc` | `4ff38da091b9963b7b5d541ad2254b7d15cb4195` | `8d956bfe0ff3175e54413fb81ce1c1fe67ff7f05` | 1 |
| 35 | `945e7012a90bf6672e30681064d106b56a8aa2ea` | `89932dd1a54f3b039cd09f6709914e9959b315c5` | `f0675a149d8ccc57b01022ed438afa49d248e6dc` | 1 |
| 36 | `476fa5d68967ae4646e07bb0f3507e30d823f6a6` | `c15d9267ad157cbe83443c6c010ff9f5cb5fd7a4` | `945e7012a90bf6672e30681064d106b56a8aa2ea` | 1 |
| 37 | `4829fea58ce2dfb0d0ea05e41989b5181fdc8c6b` | `2b631fe3eac8e9ba82a24b1ff9b28f89ea500498` | `476fa5d68967ae4646e07bb0f3507e30d823f6a6` | 1 |
| 38 | `0c7ca35d42f5322b34559849b354587068275377` | `85bb835c390869817b6403639e967da2dc8a1846` | `4829fea58ce2dfb0d0ea05e41989b5181fdc8c6b` | 1 |
| 39 | `61911c5f1f66a96580d0deee9c6048b90203f63b` | `b9931c679235325caa4c82760e90b4198c7d994e` | `0c7ca35d42f5322b34559849b354587068275377` | 1 |
| 40 | `78785fe6ef8239fae1fff0fdc36fb31264ec996c` | `a4f97ec414f848e8e6b9f9a3f7f5c1efbd9f99bf` | `61911c5f1f66a96580d0deee9c6048b90203f63b` | 1 |
| 41 | `63f06c430b69ecb996f635bb356ec0dd4302cb27` | `9b00bee8de2d3f158ab8dbc9b86d6861c99044cc` | `78785fe6ef8239fae1fff0fdc36fb31264ec996c` | 1 |
| 42 | `4b3736ecf2c1bd567d7dd901e8d6d261efdfa9f1` | `84209053b430a19f525fd5884c02347f8435f1c5` | `63f06c430b69ecb996f635bb356ec0dd4302cb27` | 1 |
| 43 | `403a4e27331d0e27333a395edd93a4cda6c7f484` | `6c3eb8506616a23e700aeae0553cac882c40d671` | `4b3736ecf2c1bd567d7dd901e8d6d261efdfa9f1` | 1 |

## Required handling

1. Keep every record classified as `historical_ci_missing` until trusted primary evidence is independently recovered for that exact SHA.
2. Do not infer success from a later commit, later test run, current main status, branch ancestry, or a deployment receipt for another SHA.
3. Do not change the existing ratification manifest or provenance constants based on this inventory.
4. Do not create historical CI receipts, synthetic provider results, fake workflow runs, or retroactive approvals.
5. Any future ratification proposal must separately prove commit identity, tree identity, first-parent order, exact affected paths, review/merge authority, and trusted CI evidence, and must be independently reviewed.
6. This document grants **no merge, deploy, production switch, migration, payment, publication, or commercial-launch authority**.

## Rollback

This is an additive documentation-only branch. Rollback is to delete this branch or remove this single file after review; do not rewrite main or alter historical commits.

## Preparation receipt

- Branch: `docs/fcr-historical-ci-baseline-inventory-20270101`
- Base: `a06ece307a179e7a8d39b38b612541befbcbc20f`
- Scope: one documentation inventory file only
- No PR created, no PR closed, no merge, no deployment, no Cloudflare setting change
