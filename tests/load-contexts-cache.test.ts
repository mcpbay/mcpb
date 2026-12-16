import { assert, assertEquals, assertStrictEquals } from "@std/assert";
import { fromFileUrl } from "@std/path";
import { loadContextsFromConfigFile } from "../src/utils/load-contexts-from-config-file.util.ts";
import { clearContextsCache } from "../src/utils/contexts-cache.util.ts";

interface IContextFixtureOptions {
  slug: string;
  version?: string;
  description?: string;
}

function writeContextJson(
  workspacePath: string,
  options: IContextFixtureOptions,
) {
  const { slug, version = "1.0.0", description = "A test context." } = options;
  const contextDirPath = `${workspacePath}/context_modules/${slug}`;
  const contextFilePath = `${contextDirPath}/${version}.json`;

  Deno.mkdirSync(contextDirPath, { recursive: true });
  Deno.writeTextFileSync(
    contextFilePath,
    JSON.stringify(
      {
        context: { id: 1, name: slug, slug },
        version,
        description,
        prompts: [],
        resources: [],
        tools: [],
      },
      null,
      2,
    ),
  );
}

function writeConfig(
  workspacePath: string,
  imports: Record<string, string>,
) {
  Deno.writeTextFileSync(
    `${workspacePath}/mcp-config.json`,
    JSON.stringify({ imports }, null, 2),
  );
}

function copyDirectory(sourcePath: string, targetPath: string) {
  Deno.mkdirSync(targetPath, { recursive: true });

  for (const entry of Deno.readDirSync(sourcePath)) {
    const sourceEntryPath = `${sourcePath}/${entry.name}`;
    const targetEntryPath = `${targetPath}/${entry.name}`;

    if (entry.isDirectory) {
      copyDirectory(sourceEntryPath, targetEntryPath);
    } else if (entry.isFile) {
      Deno.copyFileSync(sourceEntryPath, targetEntryPath);
    }
  }
}

Deno.test("loadContextsFromConfigFile - caches contexts until files change", async () => {
  const workspacePath = await Deno.makeTempDir({
    prefix: "mcpb-contexts-cache-test-",
  });
  const configPath = `${workspacePath}/mcp-config.json`;

  try {
    clearContextsCache();
    writeConfig(workspacePath, { demo: "1.0.0" });
    writeContextJson(workspacePath, { slug: "demo", description: "first" });

    const firstLoad = await loadContextsFromConfigFile(configPath, false);
    assertEquals(firstLoad.length, 1);
    assertEquals(firstLoad[0].description, "first");

    const cachedLoad = await loadContextsFromConfigFile(configPath, false);
    assertStrictEquals(firstLoad, cachedLoad);

    // Different description length guarantees a different fingerprint even on
    // filesystems with coarse modification timestamp resolution.
    writeContextJson(workspacePath, {
      slug: "demo",
      description: "second load",
    });

    const afterContextChange = await loadContextsFromConfigFile(
      configPath,
      false,
    );
    assertEquals(afterContextChange[0].description, "second load");
    assert(firstLoad !== afterContextChange);

    writeContextJson(workspacePath, { slug: "another" });
    writeConfig(workspacePath, { demo: "1.0.0", another: "1.0.0" });

    const afterConfigChange = await loadContextsFromConfigFile(
      configPath,
      false,
    );
    assertEquals(afterConfigChange.length, 2);
    assert(afterContextChange !== afterConfigChange);

    const forcedLoad = await loadContextsFromConfigFile(configPath, false, {
      forceReload: true,
    });
    assertEquals(forcedLoad.length, 2);
    assert(afterConfigChange !== forcedLoad);

    clearContextsCache();

    const afterCacheClear = await loadContextsFromConfigFile(configPath, false);
    assertEquals(afterCacheClear.length, 2);
    assert(forcedLoad !== afterCacheClear);
  } finally {
    clearContextsCache();

    try {
      Deno.removeSync(workspacePath, { recursive: true });
    } catch {
      // Ignore cleanup errors.
    }
  }
});

Deno.test("loadContextsFromConfigFile - invalidates directory contexts when a tool changes", async () => {
  const workspacePath = await Deno.makeTempDir({
    prefix: "mcpb-contexts-cache-dir-test-",
  });
  const configPath = `${workspacePath}/mcp-config.json`;
  const fixturePath = fromFileUrl(
    new URL("./context_modules/example-context/1.0.0", import.meta.url),
  );
  const installedPath =
    `${workspacePath}/context_modules/example-context/1.0.0`;

  try {
    clearContextsCache();
    copyDirectory(fixturePath, installedPath);
    writeConfig(workspacePath, { "example-context": "1.0.0" });

    const firstLoad = await loadContextsFromConfigFile(configPath, false);
    assertEquals(firstLoad.length, 1);
    assertEquals(firstLoad[0].tools[0].description, "Give me a greeting");

    const cachedLoad = await loadContextsFromConfigFile(configPath, false);
    assertStrictEquals(firstLoad, cachedLoad);

    const toolPath = `${installedPath}/tools/hello.ts`;
    const toolSource = Deno.readTextFileSync(toolPath);
    Deno.writeTextFileSync(
      toolPath,
      toolSource.replace("Give me a greeting", "Give me an updated greeting"),
    );

    const afterToolChange = await loadContextsFromConfigFile(configPath, false);
    assertEquals(
      afterToolChange[0].tools[0].description,
      "Give me an updated greeting",
    );
    assert(firstLoad !== afterToolChange);
  } finally {
    clearContextsCache();

    try {
      Deno.removeSync(workspacePath, { recursive: true });
    } catch {
      // Ignore cleanup errors.
    }
  }
});
