/**
 * Metadata of an environment variable declared by a context.
 *
 * Kept intentionally compatible with the API `Environment` schema while also
 * allowing local `context.json` files to declare variables with the essentials.
 */
export interface IContextEnvVariable {
  /**
   * Variable name in uppercase snake case, e.g. `ARROZ_API_KEY`.
   */
  name: string;
  /**
   * Human-readable description shown above the variable in the env file.
   */
  description?: string | null;
  /**
   * Initial value used when the variable has no assigned value yet.
   */
  default?: string | null;
  /**
   * `false` when the marketplace marks the value as fixed and non-editable.
   */
  modifiable?: boolean;
  /**
   * `true` when the context cannot work without this variable.
   */
  required?: boolean;
}
