import type { ContextVersion } from "../types/context-version.type.ts";
import type { IContextEnvMetadata } from "../types/context-env-metadata.type.ts";
import type { IContextEnvVariable } from "../types/context-env-variable.type.ts";
import { exists } from "./exists.util.ts";
import { readJsonFromFile } from "./read-json-from-file.util.ts";

export interface IContextJsonWithVariables {
  /**
   * Context name declared by the file.
   */
  name: string;
  /**
   * Optional slug alias declared by the file.
   */
  slug: string;
  /**
   * Context version declared by the file.
   */
  version: string;
  /**
   * Human-readable context description.
   */
  description: string;
  /**
   * Environment variables declared by the context.
   */
  variables: IContextEnvVariable[];
  /**
   * Deno permissions declared by the file.
   */
  deno: {
    /**
     * Permissions requested by the context.
     */
    permissions: {
      /**
       * Environment variable names the context is allowed to read.
       */
      allowedEnvironments: string[];
    };
  };
}

export interface ICreateContextEnvMetadataOptions {
  /**
   * Slug used as the key in `mcp-config.json`.
   */
  slug: string;
  /**
   * Version displayed in the section header.
   */
  version: string;
  /**
   * Context description shown below the header.
   */
  description?: string | null;
  /**
   * Variables to write into the section.
   */
  variables?: IContextEnvVariable[] | null;
  /**
   * Environment variable names allowed by the context. Used as a fallback when
   * the context does not provide explicit variable metadata.
   */
  allowedEnvironments?: string[] | null;
}

export function createContextEnvMetadata(
  options: ICreateContextEnvMetadataOptions,
): IContextEnvMetadata {
  const {
    slug,
    version,
    description,
    variables,
    allowedEnvironments,
  } = options;
  const declaredVariables = Array.isArray(variables) ? variables : [];
  const declaredNames = new Set(
    declaredVariables
      .filter((variable) => typeof variable?.name === "string")
      .map((variable) => variable.name.trim()),
  );
  const environmentNames = Array.isArray(allowedEnvironments)
    ? allowedEnvironments
    : [];
  const inferredVariables = environmentNames
    .filter((name) => typeof name === "string" && name.trim().length > 0)
    .map((name) => name.trim())
    .filter((name) => !declaredNames.has(name))
    .map((name) => ({ name, required: true }));

  return {
    slug,
    version,
    description: description ?? "",
    variables: [...declaredVariables, ...inferredVariables],
  };
}

export function readContextEnvMetadataFromVersionFile(
  path: string,
  slug: string,
): IContextEnvMetadata | null {
  if (!exists(path)) {
    return null;
  }

  const contextVersion = readJsonFromFile<ContextVersion>(path);

  return createContextEnvMetadata({
    slug,
    version: contextVersion.version,
    description: contextVersion.description ??
      contextVersion.context?.description,
    variables: contextVersion.variables,
  });
}

export function readContextEnvMetadataFromContextJson(
  path: string,
  slug: string,
): IContextEnvMetadata | null {
  if (!exists(path)) {
    return null;
  }

  const contextJson = readJsonFromFile<Partial<IContextJsonWithVariables>>(
    path,
  );

  return createContextEnvMetadata({
    slug,
    version: contextJson.version ?? "1.0.0",
    description: contextJson.description,
    variables: contextJson.variables,
    allowedEnvironments: contextJson.deno?.permissions?.allowedEnvironments,
  });
}

export function readContextEnvMetadataFromContextSource(
  source: string,
  slug: string,
) {
  return readContextEnvMetadataFromContextJson(
    `${source}/context.json`,
    slug,
  ) ??
    readContextEnvMetadataFromContextJson(
      `${source}/context/context.json`,
      slug,
    );
}
