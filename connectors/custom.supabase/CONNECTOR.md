# Supabase

- `custom.supabase` is the planned connector for the portfolio Supabase projects through the hosted Supabase MCP server at `mcp.supabase.com`. It is not registered yet, and no operation in this doc has been run.

- Status is BLOCKED on founder inputs named under Connect. Nothing here is a working connection, and no result may be reported as Supabase evidence until a live read succeeds through the registered connection.

## Connect

- Register the connection with `credentials.request_api_access` once the founder provides the inputs below. The expected shape is a hosted MCP server protected by OAuth 2.1, registered with these details once the founder completes the provider sign-in:

```json
{
  "provider": "supabase",
  "auth_scheme": "oauth2_code",
  "api_hosts": ["mcp.supabase.com"]
}
```

- The founder inputs still missing are an OAuth sign-in to the Supabase account that owns the portfolio projects, completed on the provider page during registration, and the project references for the portfolio projects once the account is connected.

- Known portfolio usage waiting on this connection includes the Se'kret Bip production project and the Truth Weaver tables. Migration history and security gate reads for those projects stay BLOCKED until the connection answers a live read.

## Credentials

- The registered connection holds the credential. Helpers import `/opt/muse/skills/custom-connector-setup/bin/dynamic_credentials.py`, which returns an `hsurr:` surrogate and places it where the provider reads the key. Muse swaps in the real credential only on an approved request to a registered host.

- Never put a key, token, password or cookie in this doc, a helper, a command argument, an environment variable or a log. Never ask the user to paste one in chat.

- Keep redirects disabled on authenticated requests.

- On a 401 or 403, check the request first. Confirm that the helper attached the credential, that the host is registered and that the placement and scopes match.

- Only when a request that carried the credential is still rejected, call `credentials.request_api_access` with the details above and `"reconnect": true`.

## Verify the connection

- After registration, prove access with one harmless read before any change in a conversation. List the projects visible to the connection and match them against the portfolio projects by reference.

- Record the read result in the report that first uses this connector, with the project references it returned. Until that read exists, treat every operation below as untested.

## Operations

- Every operation is untested. The hosted MCP server is documented by Supabase to offer project, table, query, migration and advisor tools, but this doc claims none of them until each one has been run and its output recorded here.

- Add one section per operation after it runs, with the exact command, the inputs, the output fields and the pagination behavior observed.

## Recover from errors

- A registration or sign-in failure means the connection does not exist yet. Name the missing founder input and stop instead of retrying with a different credential source.

- After a failed or timed-out change, check the current state with a read before trying again, because the first request may have completed.

## Limits

- This connector cannot do anything yet. It exists so the missing connection has a name, a home and an exact list of founder inputs.

- Supabase dashboard-only settings, such as auth provider toggles, stay founder-side even after this connection registers, unless a verified operation proves otherwise.

## Related skills

- [Local ecosystem onboarding](~/workspace/custom-skills/local-ecosystem-onboarding/SKILL.md) for the wiring audit that checks this connection.

- [Local cyber lifecycle](~/workspace/custom-skills/local-cyber-lifecycle/SKILL.md) for the lifecycle stages that consume Supabase security gate evidence.

- Use `muse.skill_search` to find other skills and `muse.connector_search` to find other connectors.
