import { assertEquals, assertRejects } from "@std/assert";
import { join, toFileUrl } from "@std/path";
import { loadContext } from "../src/utils/load-context.util.ts";
import {
  type ILoadableServerContext,
  McpServerContext,
} from "../src/classes/mcp-server-context.class.ts";

function createContextVersion(tool: {
  id: string;
  deterministic: boolean;
  cooldownMs: number;
}) {
  return {
    id: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    deletedAt: null,
    version: "1.0.0",
    prompt: "",
    description: "Deterministic test context.",
    status: "published",
    prompts: [],
    resources: [],
    tools: [
      {
        id: tool.id,
        name: "counter",
        title: "Counter",
        status: "active",
        description: "Counts executions.",
        inputSchema: {
          type: "object",
          properties: {
            value: { type: "string" },
          },
        },
        outputSchema: {
          type: "object",
          properties: {
            count: { type: "number" },
          },
        },
        execution: [
          {
            id: "strategy-1",
            type: "local-script",
            config: {
              language: "ts",
              code: `
export async function toolHandler() {
  const path = "./runs.txt";
  let content = "";

  try {
    content = await Deno.readTextFile(path);
  } catch {
    // File does not exist yet.
  }

  content += "x";
  await Deno.writeTextFile(path, content);

  return { count: content.length };
}`,
              timeout: 10000,
              deterministic: tool.deterministic,
              tags: [],
              invalidateTags: [],
              maxOutputSize: 1048576,
              placeholders: [],
              outputMapping: null,
              allowReadProject: true,
              allowWriteProject: true,
              allowedDomains: [],
              allowedPackages: [],
              allowedAppsToExecute: [],
              allowedEnvironments: [],
            },
            priority: null,
          },
        ],
        cooldownMs: tool.cooldownMs,
        annotations: null,
      },
    ],
    variables: [],
    contextId: 1,
    catalogsId: [],
    context: {
      id: 1,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      deletedAt: null,
      name: "Deterministic",
      description: "Deterministic test context.",
      slug: "det",
      type: "public",
      contextVersionsId: [],
      authorId: 1,
    },
    authorId: 1,
  };
}

async function loadTestContext(
  tempDir: string,
  options: { deterministic: boolean; cooldownMs: number },
): Promise<{
  context: ILoadableServerContext;
  serverContext: McpServerContext;
  workspacePath: string;
}> {
  const contextDir = join(tempDir, "context_modules", "det");
  await Deno.mkdir(contextDir, { recursive: true });
  await Deno.writeTextFile(
    join(contextDir, "1.0.0.json"),
    JSON.stringify(
      createContextVersion({
        id: "tool-1",
        deterministic: options.deterministic,
        cooldownMs: options.cooldownMs,
      }),
    ),
  );

  const loaded = await loadContext("det", "1.0.0", {
    configPath: join(tempDir, "mcp-config.json"),
    doNotDownload: true,
  });

  if (!loaded) {
    throw new Error("Context was not loaded.");
  }

  return {
    context: loaded,
    serverContext: new McpServerContext([loaded]),
    workspacePath: toFileUrl(tempDir + "/").href,
  };
}

Deno.test("deterministic tools cache responses and skip cooldown on cache hits", async () => {
  const tempDir = await Deno.makeTempDir({ prefix: "mcpb-cache-test-" });

  try {
    const { context, serverContext, workspacePath } = await loadTestContext(
      tempDir,
      {
        deterministic: true,
        cooldownMs: 10_000,
      },
    );
    const tool = context.tools[0];

    const first = await tool.execute(
      { value: "a", workspacePath },
      undefined as never,
      serverContext,
    );
    const second = await tool.execute(
      { value: "a", workspacePath },
      undefined as never,
      serverContext,
    );

    assertEquals(first, second);
    assertEquals(
      JSON.parse((first as { content: { text: string }[] }).content[0].text),
      { count: 1 },
    );
    assertEquals(
      await Deno.readTextFile(join(tempDir, "runs.txt")),
      "x",
    );
  } finally {
    await Deno.remove(tempDir, { recursive: true });
  }
});

Deno.test("tool cooldown rejects repeated executions before expiry", async () => {
  const tempDir = await Deno.makeTempDir({ prefix: "mcpb-cooldown-test-" });

  try {
    const { context, serverContext, workspacePath } = await loadTestContext(
      tempDir,
      {
        deterministic: false,
        cooldownMs: 10_000,
      },
    );
    const tool = context.tools[0];

    await tool.execute(
      { value: "a", workspacePath },
      undefined as never,
      serverContext,
    );

    await assertRejects(
      () =>
        tool.execute(
          { value: "b", workspacePath },
          undefined as never,
          serverContext,
        ),
      Error,
      'Too many requests for "counter".',
    );
  } finally {
    await Deno.remove(tempDir, { recursive: true });
  }
});
