import { ContextEnvSectionStatus } from "../enums/context-env-section-status.enum.ts";
import {
  commentContextEnvSection,
  findContextEnvSection,
  getContextEnvValues,
  hasAssignedContextEnvValue,
} from "./context-env-section.util.ts";
import { readEnvFileLines, writeEnvFileLines } from "./env-file-lines.util.ts";

export interface IRemoveContextEnvSectionResult {
  /**
   * Outcome of the removal operation.
   */
  status: ContextEnvSectionStatus;
  /**
   * Path of the env file that was inspected.
   */
  envFilePath: string;
}

function trimTrailingBlankLines(lines: string[]) {
  while (lines.length > 0 && lines[lines.length - 1].trim() === "") {
    lines.pop();
  }

  return lines;
}

function trimLeadingBlankLines(lines: string[]) {
  while (lines.length > 0 && lines[0].trim() === "") {
    lines.shift();
  }

  return lines;
}

export function removeContextEnvSection(
  envFilePath: string,
  slug: string,
): IRemoveContextEnvSectionResult {
  const { lines, eol } = readEnvFileLines(envFilePath);
  const section = findContextEnvSection(lines, slug);

  if (!section) {
    return { status: ContextEnvSectionStatus.NOT_FOUND, envFilePath };
  }

  if (section.commented) {
    return {
      status: ContextEnvSectionStatus.ALREADY_COMMENTED,
      envFilePath,
    };
  }

  const values = getContextEnvValues(lines, section);
  const hasAssignedValues = [...values.values()].some(
    hasAssignedContextEnvValue,
  );

  if (hasAssignedValues) {
    writeEnvFileLines(
      envFilePath,
      commentContextEnvSection(lines, section),
      eol,
    );

    return { status: ContextEnvSectionStatus.COMMENTED, envFilePath };
  }

  const before = trimTrailingBlankLines(lines.slice(0, section.startLine));
  const after = trimLeadingBlankLines(lines.slice(section.endLine));
  const nextLines = [...before];

  if (nextLines.length > 0 && after.length > 0) {
    nextLines.push("");
  }

  nextLines.push(...after);
  writeEnvFileLines(envFilePath, nextLines, eol);

  return { status: ContextEnvSectionStatus.REMOVED, envFilePath };
}
