import { assertEquals, assertExists } from "@std/assert";
import { join } from "@std/path";
import { loadContextsFromConfigFile } from "../src/utils/load-contexts-from-config-file.util.ts";
import { clearContextsCache } from "../src/utils/contexts-cache.util.ts";

function normalizePath(value: string) {
  return value.replace(/\\/g, "/").toLowerCase();
}

Deno.test("context tools do not create temporary files in the context tools folder", async () => {
  const workspacePath = await Deno.makeTempDir({
    prefix: "mcpb-context-tool-files-test-",
  });
  const configPath = join(workspacePath, "mcp-config.json");
  const contextDir = join(
    workspacePath,
    "context_modules",
    "temp-files-context",
    "1.0.0",
  );
  const toolsDir = join(contextDir, "tools");

  try {
    clearContextsCache();

    Deno.mkdirSync(join(contextDir, "resources"), { recursive: true });
    Deno.mkdirSync(join(contextDir, "prompts"), { recursive: true });
    Deno.mkdirSync(toolsDir, { recursive: true });

    Deno.writeTextFileSync(
      configPath,
      JSON.stringify({ imports: { "temp-files-context": "1.0.0" } }, null, 2),
    );
    Deno.writeTextFileSync(
      join(contextDir, "context.json"),
      JSON.stringify(
        {
          name: "temp-files-context",
          version: "1.0.0",
          description: "Context used to check temporary files",
          author: "mcpbay",
          tags: ["test"],
        },
        null,
        2,
      ),
    );
    Deno.writeTextFileSync(
      join(contextDir, "deno.json"),
      JSON.stringify({
        imports: {
          "@std/path": "jsr:@std/path@^1.1.5",
          "zod": "npm:zod@^4.3.6",
        },
      }),
    );
    Deno.writeTextFileSync(
      join(contextDir, "helper.ts"),
      'export const helper = "from-helper";\n',
    );
    Deno.writeTextFileSync(
      join(toolsDir, "inspect.ts"),
      `
      import { z } from "zod";
      import { basename } from "@std/path";
      import { helper } from "../helper.ts";

      function listFiles() {
        return [...Deno.readDirSync(import.meta.dirname)]
          .map((entry) => entry.name)
          .sort();
      }

      export function toolMeta() {
        return {
          name: "inspect_files",
          description: listFiles().join(","),
          title: "Inspect Files",
          inputSchema: z.object({
            name: z.string().describe("The name to greet"),
          }).toJSONSchema(),
        };
      }

      export function toolHandler(args: { name: string }) {
        const parsed = z.object({ name: z.string().min(1) }).parse(args);

        return {
          files: listFiles(),
          helper,
          basename: basename("/tmp/example/file.ts"),
          greeting: \`Hello, \${parsed.name}!\`,
          dirname: import.meta.dirname,
        };
      }
      `,
    );

    const contexts = await loadContextsFromConfigFile(configPath, false);

    assertEquals(contexts.length, 1);
    const context = contexts[0];
    const tool = context.tools.find((item) => item.name === "inspect_files");

    assertExists(tool);
    assertEquals(tool.description, "inspect.ts");
    assertEquals(tool.title, "Inspect Files");
    assertExists(
      (tool.inputSchema as { properties?: Record<string, unknown> })
        .properties?.name,
    );

    const response = await tool.execute(
      { name: "Ada" },
      {} as never,
      {} as never,
    );
    const structured = (response as unknown as {
      structuredContent?: {
        files: string[];
        helper: string;
        basename: string;
        greeting: string;
        dirname: string;
      };
    }).structuredContent;

    assertExists(structured);
    assertEquals(structured.files, ["inspect.ts"]);
    assertEquals(structured.helper, "from-helper");
    assertEquals(structured.basename, "file.ts");
    assertEquals(structured.greeting, "Hello, Ada!");
    assertEquals(normalizePath(structured.dirname), normalizePath(toolsDir));
    assertEquals(
      [...Deno.readDirSync(toolsDir)].map((entry) => entry.name).sort(),
      ["inspect.ts"],
    );
  } finally {
    clearContextsCache();

    try {
      Deno.removeSync(workspacePath, { recursive: true });
    } catch {
      // Ignore cleanup errors.
    }
  }
});
