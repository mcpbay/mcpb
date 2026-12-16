import { isContextEnvVariableName } from "./context-env-section.util.ts";

const ENV_VALUES_SEPARATOR = ",";
const ENV_VALUE_ASSIGNMENT_SEPARATOR = "=";

export function parseEnvValuesOption(values?: string) {
  const envValues = new Map<string, string>();
  const input = values?.trim() ?? "";

  if (!input) {
    return envValues;
  }

  const entries = input.split(ENV_VALUES_SEPARATOR);

  for (const [index, rawEntry] of entries.entries()) {
    const entry = rawEntry.trim();

    if (!entry) {
      continue;
    }

    const assignmentIndex = entry.indexOf(ENV_VALUE_ASSIGNMENT_SEPARATOR);
    const isValidAssignment = assignmentIndex > 0;
    const entryNumber = index + 1;

    if (!isValidAssignment) {
      throw new Error(
        `Invalid --env-values entry ${entryNumber}: expected KEY=value.`,
      );
    }

    const name = entry.slice(0, assignmentIndex).trim();
    const value = entry.slice(assignmentIndex + 1).trim();
    const isValidName = isContextEnvVariableName(name);

    if (!isValidName) {
      throw new Error(
        `Invalid environment variable name "${name}" in --env-values.`,
      );
    }

    envValues.set(name, value);
  }

  return envValues;
}
