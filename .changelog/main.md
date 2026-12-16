
- Added scripts/diagnose-load-contexts.ts � diagnostic script for mcpb_load_contexts timeout troubleshooting. Tests JSON-format and directory-format context loading individually with timing. Added deno run diagnose task in deno.json.
- Fixed OpenCode "Invalid input: expected object" at tools[*].outputSchema.type: onClientListTools now drops any outputSchema that is not a valid MCP object schema (contexts without an output schema were emitting `{}`). Added tests/mcp-server-context.test.ts covering outputSchema sanitization.
- Fixed mcpb_load_contexts taking minutes: Deno 2.9+ now applies a 24-hour minimum dependency age by default, which blocked @ledgo/sdk@1.1.0 in E:/Git/profit/bun/directories-submit and made each of the 73 tool metadata subprocesses fail after resolving npm. MCPBay now passes --min-dep-age=0 unless the user explicitly sets --min-dep-age. Added an in-memory contexts cache keyed by config/context file metadata, so repeated mcpb_load_contexts calls return in ~10-50 ms instead of re-reading every tool. Added forceReload/clearContextsCache(), tests, docs, and metadata.

- Completed deterministic response caching per tool/strategy/args and enforced tool cooldowns in loaded contexts; removed dead cache/cooldown code from McpServerContext.
- Returned local-script results through a unique stdout marker parsed by tsExecute, separating result from console logs.
- Fixed direct (non-shell) command execution by parsing quoted executable/arguments and handling supported shells with explicit errors.
- Fixed log date format to YYYYMMDD, reused an open append handle, and made log writes non-fatal with stderr reporting.
- Added root README.md and updated ARCHITECTURE/TOOL_STRATEGIES docs; added tests for all fixes.
