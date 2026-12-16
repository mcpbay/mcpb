import { ContextEnvSectionStatus } from "../enums/context-env-section-status.enum.ts";
import type { IContextEnvMetadata } from "../types/context-env-metadata.type.ts";
import {
  buildContextEnvSection,
  findContextEnvSection,
  getContextEnvValues,
  getEnvFileActiveValues,
  type IContextEnvSection,
  normalizeContextEnvVariables,
} from "./context-env-section.util.ts";
import { readEnvFileLines, writeEnvFileLines } from "./env-file-lines.util.ts";

export interface IUpsertContextEnvSectionResult {
  /**
   * Outcome of the upsert operation.
   */
  status: ContextEnvSectionStatus;
  /**
   * Path of the env file that was updated.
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

interface IReplaceSectionOptions {
  /**
   * Full set of lines from the env file.
   */
  lines: string[];
  /**
   * Index of the section header.
   */
  startLine: number;
  /**
   * Index of the first line after the section.
   */
  endLine: number;
  /**
   * New lines that replace the current section.
   */
  sectionLines: string[];
}

function replaceSection(options: IReplaceSectionOptions) {
  const { lines, startLine, endLine, sectionLines } = options;
  const before = trimTrailingBlankLines(lines.slice(0, startLine));
  const after = trimLeadingBlankLines(lines.slice(endLine));
  const nextLines = [...before];

  if (nextLines.length > 0) {
    nextLines.push("");
  }

  nextLines.push(...sectionLines);

  if (after.length > 0) {
    nextLines.push("", ...after);
  }

  return nextLines;
}

function getUpsertStatus(section: IContextEnvSection | null) {
  if (!section) {
    return ContextEnvSectionStatus.ADDED;
  }

  if (section.commented) {
    return ContextEnvSectionStatus.REACTIVATED;
  }

  return ContextEnvSectionStatus.UPDATED;
}

function appendSection(lines: string[], sectionLines: string[]) {
  const nextLines = trimTrailingBlankLines([...lines]);

  if (nextLines.length > 0) {
    nextLines.push("");
  }

  nextLines.push(...sectionLines);

  return nextLines;
}

export function upsertContextEnvSection(
  envFilePath: string,
  metadata: IContextEnvMetadata,
  envValues = new Map<string, string>(),
): IUpsertContextEnvSectionResult {
  const variables = normalizeContextEnvVariables(metadata.variables);
  const hasDeclaredVariables = variables.length > 0;
  const hasEnvValues = envValues.size > 0;
  const hasSectionContent = hasDeclaredVariables || hasEnvValues;

  if (!hasSectionContent) {
    return {
      status: ContextEnvSectionStatus.NO_VARIABLES,
      envFilePath,
    };
  }

  const normalizedMetadata = { ...metadata, variables };
  const { lines, eol } = readEnvFileLines(envFilePath);
  const section = findContextEnvSection(lines, metadata.slug);
  const status = getUpsertStatus(section);
  const sectionValues = section
    ? getContextEnvValues(lines, section)
    : new Map<string, string>();
  const values = new Map([...sectionValues, ...envValues]);
  const fallbackValues = getEnvFileActiveValues(lines, section);
  const sectionLines = buildContextEnvSection(
    normalizedMetadata,
    values,
    fallbackValues,
  );
  const nextLines = section
    ? replaceSection({
      lines,
      startLine: section.startLine,
      endLine: section.endLine,
      sectionLines,
    })
    : appendSection(lines, sectionLines);

  writeEnvFileLines(envFilePath, nextLines, eol);

  return { status, envFilePath };
}
