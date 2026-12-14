---
name: launch72-evidence
description: Verify signed Launch72 evidence as a non-authorizing input to existing portfolio-control-plane and repair-to-proof reviews.
version: 1.0.0
---
# Launch72 evidence intake
Use only the approved repository, exact candidate SHA, receipt kind and separately provisioned trusted public key. Run `scripts/launch72_receipt_import.py` with those explicit inputs. A valid signature authenticates the envelope, not the provider claim. Independently read GitHub effective policy, applicable checks and runtime evidence. Follow the existing founder merge authority and release gates. Never expose this operator-only workflow through the public customer MCP plugin. Do not transmit private inventories, logs, keys or receipts to public surfaces.
