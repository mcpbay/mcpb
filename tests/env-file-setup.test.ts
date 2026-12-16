import { assert, assertEquals, assertStringIncludes } from "@std/assert";
import { join } from "@std/path";
import { ENV_FILE_PATH } from "../src/constants/env-file-path.constant.ts";
import { EnvFileGitignoreStatus } from "../src/enums/env-file-gitignore-status.enum.ts";
import { addEnvFileToGitignore } from "../src/utils/add-env-file-to-gitignore.util.ts";
import { createEnvFile } from "../src/utils/create-env-file.util.ts";
import { ensureEnvFileInConfig } from "../src/utils/ensure-env-file-in-config.util.ts";
import { exists } from "../src/utils/exists.util.ts";
import { setupEnvFile } from "../src/utils/setup-env-file.util.ts";

function makeTempDir(): string {
  return Deno.makeTempDirSync({ prefix: "mcpb-env-file-test-" });
}

function cleanup(tempDir: string) {
  try {
    Deno.removeSync(tempDir, { recursive: true });
  } catch {
    // [BY-AI] Ignore cleanup errors in tests.
  }
}

Deno.test("createEnvFile should create the env file only when it does not exist", () => {
  const tempDir = makeTempDir();
  const envFilePath = join(tempDir, ENV_FILE_PATH);

  try {
    const wasCreated = createEnvFile(envFilePath);
    const wasCreatedAgain = createEnvFile(envFilePath);
    const content = Deno.readTextFileSync(envFilePath);

    assertEquals(wasCreated, true);
    assertEquals(wasCreatedAgain, false);
    assertStringIncludes(content, "MCPBAY_API_KEY=");
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("ensureEnvFileInConfig should create the config with envFile when it does not exist", () => {
  const tempDir = makeTempDir();
  const configPath = join(tempDir, "mcp-config.json");

  try {
    const configuredEnvFilePath = ensureEnvFileInConfig(configPath);
    const config = JSON.parse(Deno.readTextFileSync(configPath));

    assertEquals(configuredEnvFilePath, ENV_FILE_PATH);
    assertEquals(config.envFile, ENV_FILE_PATH);
    assertEquals(config.imports, {});
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("ensureEnvFileInConfig should add envFile to an existing config", () => {
  const tempDir = makeTempDir();
  const configPath = join(tempDir, "mcp-config.json");
  const initialConfig = { imports: { "foo-context": "1.0.0" } };

  Deno.writeTextFileSync(configPath, JSON.stringify(initialConfig, null, 2));

  try {
    ensureEnvFileInConfig(configPath);

    const config = JSON.parse(Deno.readTextFileSync(configPath));

    assertEquals(config.envFile, ENV_FILE_PATH);
    assertEquals(config.imports, initialConfig.imports);
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("ensureEnvFileInConfig should keep an already configured envFile", () => {
  const tempDir = makeTempDir();
  const configPath = join(tempDir, "mcp-config.json");
  const customEnvFile = "custom.env";

  Deno.writeTextFileSync(
    configPath,
    JSON.stringify({ imports: {}, envFile: customEnvFile }, null, 2),
  );

  try {
    const configuredEnvFilePath = ensureEnvFileInConfig(configPath);

    assertEquals(configuredEnvFilePath, customEnvFile);
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("addEnvFileToGitignore should return NO_GIT_REPOSITORY when there is no active repository", () => {
  const tempDir = makeTempDir();

  try {
    const result = addEnvFileToGitignore(ENV_FILE_PATH, tempDir);

    assertEquals(result.status, EnvFileGitignoreStatus.NO_GIT_REPOSITORY);
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("addEnvFileToGitignore should append the env file path to the gitignore file", () => {
  const tempDir = makeTempDir();
  const gitignorePath = join(tempDir, ".gitignore");
  const envFilePath = join(tempDir, ENV_FILE_PATH);

  Deno.mkdirSync(join(tempDir, ".git"));
  Deno.writeTextFileSync(gitignorePath, "node_modules");

  try {
    const result = addEnvFileToGitignore(envFilePath, tempDir);
    const content = Deno.readTextFileSync(gitignorePath);

    assertEquals(result.status, EnvFileGitignoreStatus.ADDED);
    assertEquals(result.entry, ENV_FILE_PATH);
    assert(content.endsWith("\n"));
    assertStringIncludes(content, "node_modules\n");
    assertStringIncludes(content, ENV_FILE_PATH);
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("addEnvFileToGitignore should detect an existing gitignore entry", () => {
  const tempDir = makeTempDir();
  const gitignorePath = join(tempDir, ".gitignore");
  const envFilePath = join(tempDir, ENV_FILE_PATH);
  const initialContent = `node_modules\n${ENV_FILE_PATH}\n`;

  Deno.mkdirSync(join(tempDir, ".git"));
  Deno.writeTextFileSync(gitignorePath, initialContent);

  try {
    const result = addEnvFileToGitignore(envFilePath, tempDir);
    const content = Deno.readTextFileSync(gitignorePath);

    assertEquals(result.status, EnvFileGitignoreStatus.ALREADY_IGNORED);
    assertEquals(content, initialContent);
  } finally {
    cleanup(tempDir);
  }
});

Deno.test("addEnvFileToGitignore should use the path relative to the git root", () => {
  const repoRoot = makeTempDir();
  const projectDir = join(repoRoot, "apps", "web");
  const envFilePath = join(projectDir, ENV_FILE_PATH);

  Deno.mkdirSync(join(repoRoot, ".git"));
  Deno.mkdirSync(projectDir, { recursive: true });

  try {
    const result = addEnvFileToGitignore(envFilePath, projectDir);
    const content = Deno.readTextFileSync(join(repoRoot, ".gitignore"));

    assertEquals(result.status, EnvFileGitignoreStatus.ADDED);
    assertEquals(result.entry, "apps/web/.env.mcpbay");
    assertStringIncludes(content, "apps/web/.env.mcpbay");
  } finally {
    cleanup(repoRoot);
  }
});

Deno.test("setupEnvFile should create the env file, configure the config and update the gitignore", () => {
  const tempDir = makeTempDir();
  const envFilePath = join(tempDir, ENV_FILE_PATH);
  const configPath = join(tempDir, "mcp-config.json");

  Deno.mkdirSync(join(tempDir, ".git"));

  try {
    setupEnvFile({ envFilePath, configPath, cwd: tempDir });

    const config = JSON.parse(Deno.readTextFileSync(configPath));
    const gitignoreContent = Deno.readTextFileSync(join(tempDir, ".gitignore"));

    assertEquals(exists(envFilePath), true);
    assertEquals(config.envFile, ENV_FILE_PATH);
    assertStringIncludes(gitignoreContent, ENV_FILE_PATH);
  } finally {
    cleanup(tempDir);
  }
});
