import type { IContextEnvVariable } from "./context-env-variable.type.ts";

/**
 * Information needed to render the environment variable section of a context.
 */
export interface IContextEnvMetadata {
  /**
   * Slug used as the key in `mcp-config.json`.
   */
  slug: string;
  /**
   * Version displayed next to the slug in the section header.
   */
  version: string;
  /**
   * Variables declared by the context, in the order they should be written.
   */
  variables: IContextEnvVariable[];
  /**
   * Context description shown below the section header.
   */
  description?: string;
}
