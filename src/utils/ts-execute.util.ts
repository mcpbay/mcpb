import { fromFileUrl, resolve } from "@std/path";
import { removeStaticImports } from "./remove-static-imports.util.ts";
import { getMinimumDependencyAgeArguments } from "./minimum-dependency-age.util.ts";

export interface ITSExecuteOptions {
  cwd: URL | string;
  permissions: {
    allowRead: boolean;
    allowWrite: boolean;
    allowNet: string[];
    allowedPackages: string[];
    allowedExecutables: string[];
    /**
     * Environment variables the sandboxed script is allowed to read.
     * TMPDIR, TMP and TEMP are always allowed.
     */
    allowedEnvironments?: string[];
  };
  timeout: number;
  configFilePath?: string;
  /**
   * Minimum age for npm/JSR dependencies, forwarded to Deno's `--min-dep-age`.
   */
  minDepAge?: string;
  invoke?: {
    function: string;
    arguments: unknown[];
  };
}

const DEFAULT_ALLOWED_ENVIRONMENTS = ["TMPDIR", "TMP", "TEMP"];
const ENVIRONMENT_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const IMPORT_WHITESPACE =
  `(?:\\s|\\/\\*[\\s\\S]*?\\*\\/|\\/\\/[^\\r\\n]*(?:\\r?\\n|$))*`;

function normalizeStrings(values: string[] | undefined): string[] {
  if (!Array.isArray(values)) {
    return [];
  }

  return values
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}

function getProjectDir(cwd: URL | string): string {
  if (cwd instanceof URL) {
    return fromFileUrl(cwd);
  }

  if (cwd.startsWith("file://")) {
    return fromFileUrl(cwd);
  }

  return resolve(cwd);
}

/**
 * Lists `.env` style files in the project root. These are denied explicitly so
 * a sandboxed script with project read/write access cannot exfiltrate secrets
 * loaded by MCPBay from `.env.mcpbay` (or any other dotenv file).
 */
function getProjectEnvFilePaths(projectDir: string): string[] {
  const names = new Set([".env", ".env.local", ".env.mcpbay"]);

  try {
    for (const entry of Deno.readDirSync(projectDir)) {
      if (entry.name === ".env" || entry.name.startsWith(".env.")) {
        names.add(entry.name);
      }
    }
  } catch {
    // The project directory may not exist yet.
  }

  return [...names].map((name) => resolve(projectDir, name));
}

function getConfigImportKeys(configFilePath: string | undefined): string[] {
  if (!configFilePath) {
    return [];
  }

  try {
    const config = JSON.parse(Deno.readTextFileSync(configFilePath)) as {
      imports?: Record<string, unknown>;
    };

    return Object.keys(config.imports ?? {});
  } catch {
    return [];
  }
}

/**
 * Rewrites every dynamic `import(...)` form (including whitespace, newlines and
 * comments between `import` and `(`) to the allowlist-checked wrapper.
 */
function rewriteDynamicImports(code: string): string {
  return code.replace(
    new RegExp(`(?<![\\w$.])import${IMPORT_WHITESPACE}\\(`, "g"),
    "_mcpb_import(",
  );
}

function getStaticImportSpecifiers(code: string): string[] {
  const specifiers = new Set<string>();
  const patterns = [
    new RegExp(`\\bimport${IMPORT_WHITESPACE}["']([^"']+)["']`, "g"),
    new RegExp(
      `\\b(?:import|export)${IMPORT_WHITESPACE}[\\s\\S]*?\\bfrom${IMPORT_WHITESPACE}["']([^"']+)["']`,
      "g",
    ),
  ];

  for (const pattern of patterns) {
    for (const match of code.matchAll(pattern)) {
      if (match[1]) {
        specifiers.add(match[1]);
      }
    }
  }

  return [...specifiers];
}

function validateStaticImports(
  code: string,
  allowedSpecifiers: string[],
): void {
  const allowed = new Set(allowedSpecifiers);

  for (const specifier of getStaticImportSpecifiers(code)) {
    if (!allowed.has(specifier)) {
      throw new Error(`Invalid package import: "${specifier}".`);
    }
  }
}

function killProcessTree(pid: number): void {
  if (Deno.build.os === "windows") {
    try {
      new Deno.Command("taskkill", {
        args: ["/PID", String(pid), "/T", "/F"],
        stdout: "null",
        stderr: "null",
      }).outputSync();
    } catch {
      // taskkill may be unavailable; the child.kill fallback still runs.
    }

    return;
  }

  try {
    new Deno.Command("pkill", {
      args: ["-KILL", "-P", String(pid)],
      stdout: "null",
      stderr: "null",
    }).outputSync();
  } catch {
    // pkill may be unavailable; the child.kill fallback still runs.
  }
}

function extractResult(rawOutput: string, marker: string): {
  outMessage: string;
  result?: unknown;
} {
  if (!marker) {
    return { outMessage: rawOutput.trim() };
  }

  const markerIndex = rawOutput.lastIndexOf(marker);

  if (markerIndex === -1) {
    return { outMessage: rawOutput.trim() };
  }

  const payloadStart = markerIndex + marker.length;
  const lineEnd = rawOutput.indexOf("\n", payloadStart);
  const payloadEnd = lineEnd === -1 ? rawOutput.length : lineEnd;
  const payload = rawOutput.slice(payloadStart, payloadEnd).replace(/\r$/, "");

  let result: unknown;

  try {
    result = JSON.parse(payload);
  } catch {
    throw new Error(
      "Invalid script result: expected JSON after result marker.",
    );
  }

  const before = rawOutput.slice(0, markerIndex);
  const after = lineEnd === -1 ? "" : rawOutput.slice(lineEnd + 1);

  return {
    outMessage: (before + after).trim(),
    result,
  };
}

export async function tsExecute(code: string, options: ITSExecuteOptions) {
  const { permissions, timeout, invoke, configFilePath, minDepAge } = options;
  const args: string[] = ["run"];
  const allowedPackages = normalizeStrings(permissions.allowedPackages);
  const configImportKeys = getConfigImportKeys(configFilePath);
  const effectiveAllowedPackages = [
    ...new Set([...allowedPackages, ...configImportKeys]),
  ];

  if (!configFilePath) {
    code = removeStaticImports(code);
  } else {
    validateStaticImports(code, effectiveAllowedPackages);
  }

  code = rewriteDynamicImports(code);

  const mcpbImport = `
const _mcpb_import = (() => {
  const allowed = new Set(${JSON.stringify(effectiveAllowedPackages)});
  const has = Function.prototype.call.bind(Set.prototype.has);

  return (packageName: string) => {
    if (typeof packageName !== "string" || !has(allowed, packageName)) {
      throw new Error(\`Invalid package import: "\${String(packageName)}".\`);
    }

    return import(packageName);
  };
})();
  `.trim();

  code = `${mcpbImport}\n\n${code}`;

  const resultMarker = invoke
    ? `__MCPB_TOOL_RESULT_${crypto.randomUUID()}__`
    : "";

  if (invoke) {
    code += `
const _mcpb_result = await ${invoke.function}(...${
      JSON.stringify(invoke.arguments)
    });

const _mcpb_serialized = JSON.stringify(_mcpb_result);

if (_mcpb_serialized !== undefined) {
  console.log(${JSON.stringify(resultMarker)} + _mcpb_serialized);
}`;
  }

  const workDir = Deno.makeTempDirSync({ prefix: "mcpb-ts-" });
  const codeFilePath = resolve(workDir, "script.ts");
  // The temp directory is private to this execution and cleaned up in finally.
  Deno.writeTextFileSync(codeFilePath, code);

  if (permissions.allowRead) {
    args.push(`--allow-read=./,${workDir}`);
  }

  if (permissions.allowWrite) {
    args.push(`--allow-write=./,${workDir}`);
  }

  if (permissions.allowRead || permissions.allowWrite) {
    const envFilePaths = getProjectEnvFilePaths(getProjectDir(options.cwd));

    if (envFilePaths.length) {
      if (permissions.allowRead) {
        args.push(`--deny-read=${envFilePaths.join(",")}`);
      }

      if (permissions.allowWrite) {
        args.push(`--deny-write=${envFilePaths.join(",")}`);
      }
    }
  }

  const allowedNet = normalizeStrings(permissions.allowNet);

  if (allowedNet.length) {
    args.push(`--allow-net=${allowedNet.join(",")}`);
  }

  const allowedExecutables = normalizeStrings(permissions.allowedExecutables);

  if (allowedExecutables.length) {
    args.push(`--allow-run=${allowedExecutables.join(",")}`);
  }

  args.push(...getMinimumDependencyAgeArguments(minDepAge));

  if (configFilePath) {
    args.push(`--config=${configFilePath}`);
  }

  const allowedEnvironments = new Set(DEFAULT_ALLOWED_ENVIRONMENTS);

  for (const name of normalizeStrings(permissions.allowedEnvironments)) {
    if (ENVIRONMENT_NAME_PATTERN.test(name)) {
      allowedEnvironments.add(name);
    }
  }

  args.push(`--allow-env=${[...allowedEnvironments].join(",")}`);
  args.push("--unstable-kv");
  args.push(codeFilePath);

  const command = new Deno.Command("deno", {
    args,
    cwd: options.cwd,
    stdin: "null",
    stderr: "piped",
    stdout: "piped",
  });

  const decoder = new TextDecoder();
  const child = command.spawn();
  let timedOut = false;

  const timeoutId = setTimeout(() => {
    timedOut = true;
    killProcessTree(child.pid);

    try {
      child.kill("SIGKILL");
    } catch {
      // The process may have already exited.
    }
  }, timeout);

  try {
    const { success, stderr, stdout } = await child.output();

    if (timedOut) {
      throw new Error(`Timeout: execution exceeded ${timeout}ms.`);
    }

    if (!success) {
      const errorMessage = decoder.decode(stderr).trim();

      throw new Error(
        errorMessage || `Script exited with a non-zero exit code.`,
      );
    }

    const rawOutput = decoder.decode(stdout);
    const { outMessage, result } = extractResult(rawOutput, resultMarker);

    return { outMessage, result, codeFilePath };
  } finally {
    clearTimeout(timeoutId);

    try {
      Deno.removeSync(workDir, { recursive: true });
    } catch {
      // Best-effort cleanup.
    }
  }
}
