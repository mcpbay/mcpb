import {
  assert,
  assertEquals,
  assertFalse,
  assertStringIncludes,
} from "@std/assert";
import { join } from "@std/path";
import { ContextEnvSectionStatus } from "../src/enums/context-env-section-status.enum.ts";
import { EnvFileGitignoreStatus } from "../src/enums/env-file-gitignore-status.enum.ts";
import type { IContextEnvMetadata } from "../src/types/context-env-metadata.type.ts";
import { applyContextEnvMetadata } from "../src/utils/apply-context-env-metadata.util.ts";
import {
  readContextEnvMetadataFromContextJson,
  readContextEnvMetadataFromVersionFile,
} from "../src/utils/context-env-metadata.util.ts";
import { normalizeContextEnvVariables } from "../src/utils/context-env-section.util.ts";
import { exists } from "../src/utils/exists.util.ts";
import { removeContextEnvSection } from "../src/utils/remove-context-env-section.util.ts";
import { upsertContextEnvSection } from "../src/utils/upsert-context-env-section.util.ts";

function makeTempDir(): string {
  return Deno.makeTempDirSync({ prefix: "mcpb-context-env-test-" });
}

function cleanup(tempDir: string) {
  try {
    Deno.removeSync(tempDir, { recursive: true });
  } catch {
    // [BY-AI] Ignore cleanup errors in tests.
  }
}

function createMetadata(
  overrides: Partial<IContextEnvMetadata> = {},
): IContextEnvMetadata {
  return {
    slug: "arroz-con-pollo-api",
    version: "1.0.0",
    description: "Lets the LLM order arroz con pollo.",
    variables: [
      {
        name: "ARROZ_API_URL",
        description: "Base URL of the arroz con pollo API.",
        required: true,
      },
      {
        name: "ARROZ_API_KEY",
        description: "API key used for authentication.",
        required: true,
      },
      {
        name: "ARROZ_FLAVOR",
        description: "Preferred flavor.",
        required: false,
        default: "paisa",
      },
    ],
    ...overrides,
  };
}

const INITIAL_ENV_CONTENT = [
  "API_HOST=https://papi.mcpbay.io",
  "MCPBAY_API_KEY=",
  "",
].join("\n");

Deno.test("upsertContextEnvSection should add a well formatted context section", () => {
  const tempDir = makeTempDir();
  const envFilePath = join(tempDir, ".env.mcpbay");

  try {
    Deno.writeTextFileSync(envFilePath, INITIAL_ENV_CONTENT);

    const result = upsertContextEnvSection(envFilePath, createMetadata());
    const content = Deno.readTextFileSync(envFilePath);

    assertEquals(result.status, ContextEnvSectionStatus.ADDED);
    assertStringIncludes(content, "API_HOST=https://papi.mcpbay.io");
    assertStringIncludes(
      content,
      "# MCPBay context: arroz-con-pollo-api@1.0.0",
    );
    assertStringIncludes(content, "# Lets the LLM order arroz con pollo.");
    assertStringIncludes(content, "# ARROZ_API_URL (required)");
    assertStringIncludes(
      content,
      "#   Base URL of the arroz con pollo API.",
    );
    assertStringIncludes(content, "ARROZ_API_URL=");
    assertStringIncludes(content, "# ARROZ_API_KEY (required)");
    assertStringIncludes(content, "ARROZ_API_KEY=");
    assertStringIncludes(content, "# ARROZ_FLAVOR (optional)");
    assertStringIncludes(content, "ARROZ_FLAVOR=paisa");
    assert(
      content.trimEnd().endsWith(
        "# End MCPBay context: arroz-con-pollo-api",
      ),
    );
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("upsertContextEnvSection should preserve values and update the header version", () => {
  const tempDir = makeTempDir();
  const envFilePath = join(tempDir, ".env.mcpbay");

  try {
    Deno.writeTextFileSync(envFilePath, INITIAL_ENV_CONTENT);
    upsertContextEnvSection(envFilePath, createMetadata());

    const assignedContent = Deno.readTextFileSync(envFilePath)
      .replace("ARROZ_API_URL=", "ARROZ_API_URL=https://api.example.com")
      .replace("ARROZ_API_KEY=", "ARROZ_API_KEY=super-secret");

    Deno.writeTextFileSync(envFilePath, assignedContent);

    const result = upsertContextEnvSection(
      envFilePath,
      createMetadata({
        version: "1.1.0",
        description: "Updated arroz context description.",
      }),
    );
    const content = Deno.readTextFileSync(envFilePath);

    assertEquals(result.status, ContextEnvSectionStatus.UPDATED);
    assertStringIncludes(
      content,
      "# MCPBay context: arroz-con-pollo-api@1.1.0",
    );
    assertStringIncludes(content, "# Updated arroz context description.");
    assertStringIncludes(content, "ARROZ_API_URL=https://api.example.com");
    assertStringIncludes(content, "ARROZ_API_KEY=super-secret");
    assertFalse(content.includes("arroz-con-pollo-api@1.0.0"));
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("upsertContextEnvSection should reactivate a commented section and keep its values", () => {
  const tempDir = makeTempDir();
  const envFilePath = join(tempDir, ".env.mcpbay");

  try {
    Deno.writeTextFileSync(envFilePath, INITIAL_ENV_CONTENT);
    upsertContextEnvSection(envFilePath, createMetadata());
    Deno.writeTextFileSync(
      envFilePath,
      Deno.readTextFileSync(envFilePath).replace(
        "ARROZ_API_KEY=",
        "ARROZ_API_KEY=super-secret",
      ),
    );

    removeContextEnvSection(envFilePath, "arroz-con-pollo-api");

    const result = upsertContextEnvSection(envFilePath, createMetadata());
    const content = Deno.readTextFileSync(envFilePath);

    assertEquals(result.status, ContextEnvSectionStatus.REACTIVATED);
    assertStringIncludes(
      content,
      "# MCPBay context: arroz-con-pollo-api@1.0.0",
    );
    assertStringIncludes(
      content,
      "# End MCPBay context: arroz-con-pollo-api",
    );
    assertFalse(content.includes("# # MCPBay context:"));
    assertStringIncludes(content, "ARROZ_API_KEY=super-secret");
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("upsertContextEnvSection should not touch the env file when there are no variables", () => {
  const tempDir = makeTempDir();
  const envFilePath = join(tempDir, ".env.mcpbay");

  try {
    Deno.writeTextFileSync(envFilePath, INITIAL_ENV_CONTENT);

    const result = upsertContextEnvSection(
      envFilePath,
      createMetadata({ variables: [] }),
    );

    assertEquals(result.status, ContextEnvSectionStatus.NO_VARIABLES);
    assertEquals(
      Deno.readTextFileSync(envFilePath),
      INITIAL_ENV_CONTENT,
    );
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("upsertContextEnvSection should be idempotent when called twice with the same metadata", () => {
  const tempDir = makeTempDir();
  const envFilePath = join(tempDir, ".env.mcpbay");

  try {
    Deno.writeTextFileSync(envFilePath, INITIAL_ENV_CONTENT);
    upsertContextEnvSection(envFilePath, createMetadata());

    const firstContent = Deno.readTextFileSync(envFilePath);
    const result = upsertContextEnvSection(envFilePath, createMetadata());

    assertEquals(result.status, ContextEnvSectionStatus.UPDATED);
    assertEquals(Deno.readTextFileSync(envFilePath), firstContent);
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("upsertContextEnvSection should reuse a variable value already configured by another context", () => {
  const tempDir = makeTempDir();
  const envFilePath = join(tempDir, ".env.mcpbay");
  const sharedVariable = {
    name: "SHARED_KEY",
    description: "Shared API key.",
    required: true,
  };

  try {
    Deno.writeTextFileSync(envFilePath, INITIAL_ENV_CONTENT);
    upsertContextEnvSection(
      envFilePath,
      createMetadata({
        slug: "context-a",
        variables: [sharedVariable],
      }),
    );
    Deno.writeTextFileSync(
      envFilePath,
      Deno.readTextFileSync(envFilePath).replace(
        "SHARED_KEY=",
        "SHARED_KEY=shared-secret",
      ),
    );

    upsertContextEnvSection(
      envFilePath,
      createMetadata({
        slug: "context-b",
        variables: [sharedVariable],
      }),
    );

    const contentWithBothSections = Deno.readTextFileSync(envFilePath);
    const activeSharedLines = contentWithBothSections
      .split(/\r?\n/)
      .filter((line) => line === "SHARED_KEY=shared-secret");

    assertEquals(activeSharedLines.length, 2);

    removeContextEnvSection(envFilePath, "context-a");

    const contentAfterRemovingFirstContext = Deno.readTextFileSync(
      envFilePath,
    );
    const remainingActiveSharedLines = contentAfterRemovingFirstContext
      .split(/\r?\n/)
      .filter((line) => line === "SHARED_KEY=shared-secret");

    assertEquals(remainingActiveSharedLines.length, 1);
    assertStringIncludes(
      contentAfterRemovingFirstContext,
      "# SHARED_KEY=shared-secret",
    );
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("upsertContextEnvSection should preserve extra variables added inside the section", () => {
  const tempDir = makeTempDir();
  const envFilePath = join(tempDir, ".env.mcpbay");

  try {
    Deno.writeTextFileSync(envFilePath, INITIAL_ENV_CONTENT);
    upsertContextEnvSection(envFilePath, createMetadata());

    const contentWithExtraVariable = Deno.readTextFileSync(envFilePath)
      .replace(
        "ARROZ_FLAVOR=paisa",
        "ARROZ_FLAVOR=paisa\nCUSTOM_VARIABLE=custom",
      );
    Deno.writeTextFileSync(envFilePath, contentWithExtraVariable);

    upsertContextEnvSection(envFilePath, createMetadata());
    const content = Deno.readTextFileSync(envFilePath);

    assertStringIncludes(content, "# Additional variables");
    assertStringIncludes(content, "CUSTOM_VARIABLE=custom");
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("removeContextEnvSection should delete the section when all variables are empty", () => {
  const tempDir = makeTempDir();
  const envFilePath = join(tempDir, ".env.mcpbay");

  try {
    Deno.writeTextFileSync(envFilePath, INITIAL_ENV_CONTENT);
    upsertContextEnvSection(envFilePath, createMetadata());
    Deno.writeTextFileSync(
      envFilePath,
      Deno.readTextFileSync(envFilePath).replace(
        "ARROZ_FLAVOR=paisa",
        "ARROZ_FLAVOR=",
      ),
    );

    const result = removeContextEnvSection(envFilePath, "arroz-con-pollo-api");
    const content = Deno.readTextFileSync(envFilePath);

    assertEquals(result.status, ContextEnvSectionStatus.REMOVED);
    assertStringIncludes(content, "API_HOST=https://papi.mcpbay.io");
    assertFalse(content.includes("MCPBay context: arroz-con-pollo-api"));
    assertFalse(content.includes("ARROZ_API_URL="));
    assertFalse(content.includes("ARROZ_API_KEY="));
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("removeContextEnvSection should comment the whole section when a value is assigned", () => {
  const tempDir = makeTempDir();
  const envFilePath = join(tempDir, ".env.mcpbay");

  try {
    Deno.writeTextFileSync(envFilePath, INITIAL_ENV_CONTENT);
    upsertContextEnvSection(envFilePath, createMetadata());

    const assignedContent = Deno.readTextFileSync(envFilePath)
      .replace("ARROZ_API_KEY=", "ARROZ_API_KEY=super-secret");
    Deno.writeTextFileSync(envFilePath, assignedContent);

    const result = removeContextEnvSection(envFilePath, "arroz-con-pollo-api");
    const content = Deno.readTextFileSync(envFilePath);

    assertEquals(result.status, ContextEnvSectionStatus.COMMENTED);
    assertStringIncludes(content, "API_HOST=https://papi.mcpbay.io");
    assertStringIncludes(
      content,
      "# # MCPBay context: arroz-con-pollo-api@1.0.0",
    );
    assertStringIncludes(
      content,
      "# # End MCPBay context: arroz-con-pollo-api",
    );
    assertStringIncludes(content, "# # ARROZ_API_KEY (required)");
    assertStringIncludes(content, "# ARROZ_API_KEY=super-secret");
    assertFalse(content.includes("\nARROZ_API_KEY=super-secret"));
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("removeContextEnvSection should keep an already commented section unchanged", () => {
  const tempDir = makeTempDir();
  const envFilePath = join(tempDir, ".env.mcpbay");

  try {
    Deno.writeTextFileSync(envFilePath, INITIAL_ENV_CONTENT);
    upsertContextEnvSection(envFilePath, createMetadata());
    Deno.writeTextFileSync(
      envFilePath,
      Deno.readTextFileSync(envFilePath).replace(
        "ARROZ_API_KEY=",
        "ARROZ_API_KEY=super-secret",
      ),
    );

    removeContextEnvSection(envFilePath, "arroz-con-pollo-api");

    const commentedContent = Deno.readTextFileSync(envFilePath);
    const result = removeContextEnvSection(
      envFilePath,
      "arroz-con-pollo-api",
    );

    assertEquals(result.status, ContextEnvSectionStatus.ALREADY_COMMENTED);
    assertEquals(Deno.readTextFileSync(envFilePath), commentedContent);
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("removeContextEnvSection should not delete global variables added after the section", () => {
  const tempDir = makeTempDir();
  const envFilePath = join(tempDir, ".env.mcpbay");
  const metadata = createMetadata({
    variables: [
      {
        name: "ARROZ_API_KEY",
        description: "API key.",
        required: true,
      },
    ],
  });

  try {
    Deno.writeTextFileSync(envFilePath, INITIAL_ENV_CONTENT);
    upsertContextEnvSection(envFilePath, metadata);
    Deno.writeTextFileSync(
      envFilePath,
      `${Deno.readTextFileSync(envFilePath).trimEnd()}\n\nGLOBAL_VAR=keep-me\n`,
    );

    upsertContextEnvSection(envFilePath, metadata);

    const result = removeContextEnvSection(envFilePath, "arroz-con-pollo-api");
    const content = Deno.readTextFileSync(envFilePath);

    assertEquals(result.status, ContextEnvSectionStatus.REMOVED);
    assertStringIncludes(content, "API_HOST=https://papi.mcpbay.io");
    assertStringIncludes(content, "GLOBAL_VAR=keep-me");
    assertFalse(content.includes("MCPBay context:"));
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("removeContextEnvSection should handle legacy sections without a footer", () => {
  const tempDir = makeTempDir();
  const envFilePath = join(tempDir, ".env.mcpbay");
  const legacyContent = [
    "API_HOST=https://papi.mcpbay.io",
    "",
    "# MCPBay context: legacy-context@1.0.0",
    "# Legacy description.",
    "#",
    "# LEGACY_KEY (required)",
    "#   Legacy key.",
    "LEGACY_KEY=",
    "",
    "GLOBAL_VAR=keep-me",
    "",
  ].join("\n");

  try {
    Deno.writeTextFileSync(envFilePath, legacyContent);

    const result = removeContextEnvSection(envFilePath, "legacy-context");
    const content = Deno.readTextFileSync(envFilePath);

    assertEquals(result.status, ContextEnvSectionStatus.REMOVED);
    assertStringIncludes(content, "API_HOST=https://papi.mcpbay.io");
    assertStringIncludes(content, "GLOBAL_VAR=keep-me");
    assertFalse(content.includes("LEGACY_KEY"));
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("removeContextEnvSection should return NOT_FOUND when the context has no section", () => {
  const tempDir = makeTempDir();
  const envFilePath = join(tempDir, ".env.mcpbay");

  try {
    Deno.writeTextFileSync(envFilePath, INITIAL_ENV_CONTENT);

    const result = removeContextEnvSection(envFilePath, "missing-context");

    assertEquals(result.status, ContextEnvSectionStatus.NOT_FOUND);
    assertEquals(
      Deno.readTextFileSync(envFilePath),
      INITIAL_ENV_CONTENT,
    );
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("normalizeContextEnvVariables should skip invalid and duplicate names", () => {
  const variables = normalizeContextEnvVariables([
    { name: "VALID_NAME", required: true },
    { name: "VALID_NAME", required: false },
    { name: "invalid-name" },
    { name: "1INVALID" },
    { name: "" },
  ]);

  assertEquals(variables.length, 1);
  assertEquals(variables[0].name, "VALID_NAME");
  assertEquals(variables[0].required, true);
});

Deno.test("readContextEnvMetadataFromContextJson should read variables from a local context.json", () => {
  const tempDir = makeTempDir();
  const contextJsonPath = join(tempDir, "context.json");

  try {
    Deno.writeTextFileSync(
      contextJsonPath,
      JSON.stringify({
        name: "arroz-con-pollo-api",
        version: "2.0.0",
        description: "Context description.",
        variables: [
          {
            name: "ARROZ_API_KEY",
            description: "API key.",
            required: true,
          },
        ],
      }),
    );

    const metadata = readContextEnvMetadataFromContextJson(
      contextJsonPath,
      "arroz-con-pollo-api",
    );

    assertEquals(metadata?.slug, "arroz-con-pollo-api");
    assertEquals(metadata?.version, "2.0.0");
    assertEquals(metadata?.description, "Context description.");
    assertEquals(metadata?.variables.length, 1);
    assertEquals(metadata?.variables[0].name, "ARROZ_API_KEY");
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("readContextEnvMetadataFromContextJson should infer variables from allowedEnvironments", () => {
  const tempDir = makeTempDir();
  const contextJsonPath = join(tempDir, "context.json");

  try {
    Deno.writeTextFileSync(
      contextJsonPath,
      JSON.stringify({
        name: "ledgo-platform",
        version: "1.5.0",
        description: "LedGo context.",
        deno: {
          permissions: {
            allowedEnvironments: [
              "LEDGO_BASE_URL",
              "LEDGO_TOKEN",
              "LEDGO_ORGANIZATION_ID",
            ],
          },
        },
        variables: [
          {
            name: "LEDGO_TOKEN",
            description: "Integration token.",
            required: true,
          },
        ],
      }),
    );

    const metadata = readContextEnvMetadataFromContextJson(
      contextJsonPath,
      "ledgo-platform",
    );

    assertEquals(metadata?.variables.length, 3);
    assertEquals(
      metadata?.variables.map((variable) => variable.name),
      [
        "LEDGO_TOKEN",
        "LEDGO_BASE_URL",
        "LEDGO_ORGANIZATION_ID",
      ],
    );
    assertEquals(metadata?.variables[0].required, true);
    assertEquals(metadata?.variables[1].required, true);
    assertEquals(metadata?.variables[2].required, true);
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("readContextEnvMetadataFromVersionFile should read variables and the version description", () => {
  const tempDir = makeTempDir();
  const versionFilePath = join(tempDir, "1.0.0.json");

  try {
    Deno.writeTextFileSync(
      versionFilePath,
      JSON.stringify({
        version: "1.0.0",
        description: "Version description.",
        context: { description: "Context description." },
        variables: [
          {
            name: "ARROZ_API_URL",
            description: "Base URL.",
            required: true,
          },
        ],
      }),
    );

    const metadata = readContextEnvMetadataFromVersionFile(
      versionFilePath,
      "arroz-con-pollo-api",
    );

    assertEquals(metadata?.slug, "arroz-con-pollo-api");
    assertEquals(metadata?.version, "1.0.0");
    assertEquals(metadata?.description, "Version description.");
    assertEquals(metadata?.variables.length, 1);
    assertEquals(metadata?.variables[0].name, "ARROZ_API_URL");
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("applyContextEnvMetadata should create the env file, link it in the config and update the gitignore", () => {
  const tempDir = makeTempDir();
  const configPath = join(tempDir, "mcp-config.json");

  Deno.mkdirSync(join(tempDir, ".git"));
  Deno.writeTextFileSync(
    configPath,
    JSON.stringify({ imports: {} }, null, 2),
  );

  try {
    const result = applyContextEnvMetadata(createMetadata(), {
      configPath,
      cwd: tempDir,
    });
    const config = JSON.parse(Deno.readTextFileSync(configPath));
    const gitignoreContent = Deno.readTextFileSync(
      join(tempDir, ".gitignore"),
    );
    const envFileContent = Deno.readTextFileSync(
      join(tempDir, ".env.mcpbay"),
    );

    assertEquals(result.status, ContextEnvSectionStatus.ADDED);
    assertEquals(result.envFileCreated, true);
    assertEquals(result.gitignoreStatus, EnvFileGitignoreStatus.ADDED);
    assertEquals(config.envFile, ".env.mcpbay");
    assertStringIncludes(gitignoreContent, ".env.mcpbay");
    assertStringIncludes(
      envFileContent,
      "# MCPBay context: arroz-con-pollo-api@1.0.0",
    );
    assertStringIncludes(envFileContent, "MCPBAY_API_KEY=");
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("applyContextEnvMetadata should not create an env file when the context has no variables", () => {
  const tempDir = makeTempDir();
  const configPath = join(tempDir, "mcp-config.json");

  try {
    const result = applyContextEnvMetadata(
      createMetadata({ variables: [] }),
      { configPath, cwd: tempDir },
    );

    assertEquals(result.status, ContextEnvSectionStatus.NO_VARIABLES);
    assertEquals(exists(join(tempDir, ".env.mcpbay")), false);
    assertEquals(exists(configPath), false);
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("upsertContextEnvSection should apply provided env values and keep declared defaults", () => {
  const tempDir = makeTempDir();
  const envFilePath = join(tempDir, ".env.mcpbay");
  const envValues = new Map([
    ["ARROZ_API_URL", "https://custom.example.com"],
    ["ARROZ_API_KEY", "sk_live_123"],
    ["EXTRA_VAR", "extra"],
  ]);

  try {
    Deno.writeTextFileSync(envFilePath, INITIAL_ENV_CONTENT);

    const result = upsertContextEnvSection(
      envFilePath,
      createMetadata(),
      envValues,
    );
    const content = Deno.readTextFileSync(envFilePath);

    assertEquals(result.status, ContextEnvSectionStatus.ADDED);
    assertStringIncludes(
      content,
      "ARROZ_API_URL=https://custom.example.com",
    );
    assertStringIncludes(content, "ARROZ_API_KEY=sk_live_123");
    assertStringIncludes(content, "ARROZ_FLAVOR=paisa");
    assertStringIncludes(content, "# Additional variables");
    assertStringIncludes(content, "EXTRA_VAR=extra");
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("upsertContextEnvSection should create a section from env values when the context declares no variables", () => {
  const tempDir = makeTempDir();
  const envFilePath = join(tempDir, ".env.mcpbay");
  const envValues = new Map([
    ["HOLA", "123"],
    ["MODE", "sandbox"],
  ]);

  try {
    const result = upsertContextEnvSection(
      envFilePath,
      createMetadata({ variables: [] }),
      envValues,
    );
    const content = Deno.readTextFileSync(envFilePath);

    assertEquals(result.status, ContextEnvSectionStatus.ADDED);
    assertStringIncludes(
      content,
      "# MCPBay context: arroz-con-pollo-api@1.0.0",
    );
    assertStringIncludes(content, "# Additional variables");
    assertStringIncludes(content, "HOLA=123");
    assertStringIncludes(content, "MODE=sandbox");
    assertStringIncludes(
      content,
      "# End MCPBay context: arroz-con-pollo-api",
    );
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("upsertContextEnvSection should clear a value provided as empty", () => {
  const tempDir = makeTempDir();
  const envFilePath = join(tempDir, ".env.mcpbay");

  try {
    Deno.writeTextFileSync(envFilePath, INITIAL_ENV_CONTENT);
    upsertContextEnvSection(envFilePath, createMetadata());
    Deno.writeTextFileSync(
      envFilePath,
      Deno.readTextFileSync(envFilePath).replace(
        "ARROZ_API_KEY=",
        "ARROZ_API_KEY=super-secret",
      ),
    );

    upsertContextEnvSection(
      envFilePath,
      createMetadata(),
      new Map([["ARROZ_API_KEY", ""]]),
    );
    const content = Deno.readTextFileSync(envFilePath);

    assertStringIncludes(content, "ARROZ_API_KEY=");
    assertFalse(content.includes("ARROZ_API_KEY=super-secret"));
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("applyContextEnvMetadata should write provided env values", () => {
  const tempDir = makeTempDir();
  const configPath = join(tempDir, "mcp-config.json");
  const envFilePath = join(tempDir, ".env.mcpbay");

  try {
    const result = applyContextEnvMetadata(createMetadata(), {
      configPath,
      cwd: tempDir,
      envFilePath,
      envValues: new Map([
        ["ARROZ_API_URL", "https://custom.example.com"],
        ["ARROZ_API_KEY", "sk_live_123"],
      ]),
    });
    const content = Deno.readTextFileSync(envFilePath);

    assertEquals(result.status, ContextEnvSectionStatus.ADDED);
    assertStringIncludes(
      content,
      "ARROZ_API_URL=https://custom.example.com",
    );
    assertStringIncludes(content, "ARROZ_API_KEY=sk_live_123");
  } finally {
    cleanup(tempDir);
  }
});
