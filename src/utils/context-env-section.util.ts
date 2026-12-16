import type { IContextEnvMetadata } from "../types/context-env-metadata.type.ts";
import type { IContextEnvVariable } from "../types/context-env-variable.type.ts";

export const CONTEXT_ENV_HEADER_PREFIX = "# MCPBay context:";

const CONTEXT_ENV_HEADER_PATTERN =
  /^#\s+(?:#\s+)?MCPBay context:\s+(.+?)@([^\s#]+)\s*$/i;
const CONTEXT_ENV_FOOTER_PATTERN =
  /^#\s+(?:#\s+)?End MCPBay context:\s+(.+?)\s*$/i;
const COMMENTED_CONTEXT_ENV_HEADER_PATTERN = /^#\s+#\s+/;
const ENV_ASSIGNMENT_PATTERN =
  /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/i;
const ENV_VARIABLE_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

export interface IContextEnvSection {
  /**
   * Slug of the context that owns the section.
   */
  slug: string;
  /**
   * Version displayed in the section header.
   */
  version: string;
  /**
   * Index of the section header.
   */
  startLine: number;
  /**
   * Index of the first line after the section (exclusive).
   */
  endLine: number;
  /**
   * `true` when the whole section was commented by `mcpb remove`.
   */
  commented: boolean;
}

interface IContextEnvHeader {
  /**
   * Slug parsed from the header line.
   */
  slug: string;
  /**
   * Version parsed from the header line.
   */
  version: string;
  /**
   * `true` when the header itself is commented.
   */
  commented: boolean;
}

function parseContextEnvFooter(line: string): string | null {
  const match = line.match(CONTEXT_ENV_FOOTER_PATTERN);

  return match ? match[1] : null;
}

export function isContextEnvVariableName(name: string) {
  const isValidName = ENV_VARIABLE_NAME_PATTERN.test(name);

  return isValidName;
}

export function normalizeContextEnvVariables(
  variables: IContextEnvVariable[] = [],
) {
  const variablesByName = new Map<string, IContextEnvVariable>();

  for (const variable of variables) {
    if (!variable || typeof variable.name !== "string") {
      continue;
    }

    const name = variable.name.trim();
    const isValidName = isContextEnvVariableName(name);
    const isDuplicateName = variablesByName.has(name);

    if (!isValidName || isDuplicateName) {
      continue;
    }

    variablesByName.set(name, { ...variable, name });
  }

  return [...variablesByName.values()];
}

function parseContextEnvHeader(line: string): IContextEnvHeader | null {
  const match = line.match(CONTEXT_ENV_HEADER_PATTERN);

  if (!match) {
    return null;
  }

  return {
    slug: match[1],
    version: match[2],
    commented: COMMENTED_CONTEXT_ENV_HEADER_PATTERN.test(line),
  };
}

export function findContextEnvSection(
  lines: string[],
  slug: string,
): IContextEnvSection | null {
  for (let index = 0; index < lines.length; index++) {
    const header = parseContextEnvHeader(lines[index]);

    if (!header || header.slug !== slug) {
      continue;
    }

    let endLine = lines.length;
    let hasFooter = false;

    for (let nextIndex = index + 1; nextIndex < lines.length; nextIndex++) {
      const footerSlug = parseContextEnvFooter(lines[nextIndex]);

      if (footerSlug === slug) {
        endLine = nextIndex + 1;
        hasFooter = true;
        break;
      }

      if (parseContextEnvHeader(lines[nextIndex])) {
        endLine = nextIndex;
        break;
      }
    }

    // [BY-AI] Legacy sections (created before the footer marker existed) end at
    // the first blank line so variables added after the section are not
    // swallowed.
    if (!hasFooter) {
      for (let nextIndex = index + 1; nextIndex < endLine; nextIndex++) {
        if (lines[nextIndex].trim() === "") {
          endLine = nextIndex;
          break;
        }
      }
    }

    return {
      ...header,
      startLine: index,
      endLine,
    };
  }

  return null;
}

export function getContextEnvValues(
  lines: string[],
  section: IContextEnvSection,
) {
  const { startLine, endLine, commented } = section;
  const values = new Map<string, string>();

  for (let index = startLine + 1; index < endLine; index++) {
    let line = lines[index];

    if (commented && line.startsWith("# ")) {
      line = line.slice(2);
    }

    if (line.trimStart().startsWith("#")) {
      continue;
    }

    const match = line.match(ENV_ASSIGNMENT_PATTERN);

    if (match) {
      values.set(match[1], match[2].trim());
    }
  }

  return values;
}

/**
 * [BY-AI] Collects the active assignments of the file, optionally ignoring a
 * section. Used to reuse values that are already configured for another
 * context.
 */
export function getEnvFileActiveValues(
  lines: string[],
  excludedSection?: IContextEnvSection | null,
) {
  const values = new Map<string, string>();

  for (let index = 0; index < lines.length; index++) {
    if (
      excludedSection && index >= excludedSection.startLine &&
      index < excludedSection.endLine
    ) {
      continue;
    }

    const line = lines[index];

    if (line.trimStart().startsWith("#")) {
      continue;
    }

    const match = line.match(ENV_ASSIGNMENT_PATTERN);

    if (match) {
      values.set(match[1], match[2].trim());
    }
  }

  return values;
}

function normalizeEnvValue(value: string | null | undefined) {
  return String(value ?? "").replace(/[\r\n]+/g, " ").trim();
}

function getInitialVariableValue(
  variable: IContextEnvVariable,
  values: Map<string, string>,
  fallbackValues: Map<string, string>,
) {
  const hasValue = values.has(variable.name);

  if (hasValue) {
    return values.get(variable.name) as string;
  }

  const hasFallbackValue = fallbackValues.has(variable.name);

  if (hasFallbackValue) {
    return fallbackValues.get(variable.name) as string;
  }

  return String(variable.default ?? "");
}

function getVariableFlags(variable: IContextEnvVariable) {
  const flags = [variable.required ? "required" : "optional"];

  if (variable.modifiable === false) {
    flags.push("fixed");
  }

  return flags.join(", ");
}

export function buildContextEnvSection(
  metadata: IContextEnvMetadata,
  values = new Map<string, string>(),
  fallbackValues = new Map<string, string>(),
): string[] {
  const {
    slug,
    version,
    variables: metadataVariables,
    description: metadataDescription,
  } = metadata;
  const variables = normalizeContextEnvVariables(metadataVariables);
  const lines = [`${CONTEXT_ENV_HEADER_PREFIX} ${slug}@${version}`];
  const description = String(metadataDescription ?? "").trim();

  if (description) {
    for (const descriptionLine of description.split(/\r?\n/)) {
      lines.push(descriptionLine.trim() ? `# ${descriptionLine.trim()}` : "#");
    }
  }

  const declaredVariableNames = new Set(
    variables.map((variable) => variable.name),
  );
  const additionalValues = [...values.entries()].filter(([name]) =>
    !declaredVariableNames.has(name)
  );
  const hasDeclaredVariables = variables.length > 0;
  const hasAdditionalValues = additionalValues.length > 0;

  if (hasDeclaredVariables) {
    lines.push("#");

    variables.forEach((variable, index) => {
      if (index > 0) {
        lines.push("#");
      }

      lines.push(`# ${variable.name} (${getVariableFlags(variable)})`);

      const variableDescription = String(variable.description ?? "").trim();

      if (variableDescription) {
        for (const descriptionLine of variableDescription.split(/\r?\n/)) {
          lines.push(
            descriptionLine.trim() ? `#   ${descriptionLine.trim()}` : "#",
          );
        }
      }

      const value = normalizeEnvValue(
        getInitialVariableValue(variable, values, fallbackValues),
      );

      lines.push(`${variable.name}=${value}`);
    });
  }

  if (hasAdditionalValues) {
    lines.push("#", "# Additional variables");

    for (const [name, value] of additionalValues) {
      const normalizedValue = normalizeEnvValue(value);

      lines.push(`${name}=${normalizedValue}`);
    }
  }

  lines.push(`# End MCPBay context: ${slug}`);

  return lines;
}

export function hasAssignedContextEnvValue(value: string) {
  const trimmedValue = value.trim();

  if (!trimmedValue || trimmedValue.startsWith("#")) {
    return false;
  }

  const isQuoted =
    (trimmedValue.startsWith('"') && trimmedValue.endsWith('"')) ||
    (trimmedValue.startsWith("'") && trimmedValue.endsWith("'"));

  if (isQuoted) {
    return trimmedValue.slice(1, -1).trim().length > 0;
  }

  return true;
}

export function commentContextEnvSection(
  lines: string[],
  section: IContextEnvSection,
) {
  const { startLine, endLine } = section;
  const nextLines = [...lines];

  for (let index = startLine; index < endLine; index++) {
    if (nextLines[index].trim() !== "") {
      nextLines[index] = `# ${nextLines[index]}`;
    }
  }

  return nextLines;
}
