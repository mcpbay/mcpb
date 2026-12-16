import { crashIfNot } from "./crash-if-not.util.ts";

/**
 * Deno 2.9 enables a 24-hour minimum dependency age by default. MCPBay
 * disables it by default so contexts that pin freshly published npm/JSR
 * versions keep loading; users can opt in with `--min-dep-age`.
 */
const DEFAULT_MIN_DEP_AGE = "0";
const MINIMUM_DEPENDENCY_AGE_SINCE = { major: 2, minor: 9 } as const;

let cachedDenoSupportsMinimumDependencyAge: boolean | undefined;

export interface IMinimumDependencyAgeOptions {
  /**
   * Overrides the Deno capability check. Intended for tests.
   */
  supportsMinimumDependencyAge?: boolean;
}

function parseVersion(version: string): [number, number, number] | undefined {
  const match = version.match(/(\d+)\.(\d+)\.(\d+)/);

  if (!match) {
    return undefined;
  }

  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function detectDenoVersion(): string {
  try {
    const output = new Deno.Command("deno", {
      args: ["--version"],
      stdout: "piped",
      stderr: "null",
    }).outputSync();

    return new TextDecoder().decode(output.stdout);
  } catch {
    // If the `deno` binary cannot be executed, fall back to the runtime
    // version embedded in MCPBay.
    return Deno.version.deno;
  }
}

function denoSupportsMinimumDependencyAge(): boolean {
  if (cachedDenoSupportsMinimumDependencyAge !== undefined) {
    return cachedDenoSupportsMinimumDependencyAge;
  }

  const version = parseVersion(detectDenoVersion()) ??
    parseVersion(Deno.version.deno);

  if (!version) {
    cachedDenoSupportsMinimumDependencyAge = false;
    return cachedDenoSupportsMinimumDependencyAge;
  }

  const [major, minor] = version;
  const { major: minMajor, minor: minMinor } = MINIMUM_DEPENDENCY_AGE_SINCE;

  cachedDenoSupportsMinimumDependencyAge = major > minMajor ||
    (major === minMajor && minor >= minMinor);

  return cachedDenoSupportsMinimumDependencyAge;
}

/**
 * Builds the Deno argument used to configure the minimum dependency age.
 *
 * Accepts the same values as Deno's `--min-dep-age` flag: minutes, ISO-8601
 * durations, RFC3339 timestamps, or `0` to disable the policy.
 *
 * When no value is configured, the policy is explicitly disabled on Deno
 * versions that apply it by default. This avoids resolving the same blocked
 * dependency once per context tool, which used to make context loading take
 * several minutes before failing.
 */
export function getMinimumDependencyAgeArguments(
  minDepAge?: string,
  options: IMinimumDependencyAgeOptions = {},
): string[] {
  const supportsMinimumDependencyAge = options.supportsMinimumDependencyAge ??
    denoSupportsMinimumDependencyAge();

  if (minDepAge === undefined) {
    return supportsMinimumDependencyAge
      ? [`--min-dep-age=${DEFAULT_MIN_DEP_AGE}`]
      : [];
  }

  const trimmedMinDepAge = minDepAge.trim();

  crashIfNot(
    trimmedMinDepAge.length > 0,
    "The `--min-dep-age` option requires a non-empty value.",
  );

  return [`--min-dep-age=${trimmedMinDepAge}`];
}
