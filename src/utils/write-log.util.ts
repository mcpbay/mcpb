import { LogLevel } from "@mcpbay/easy-mcp-server/enums";

const ENABLE_LOGS = Boolean(Deno.env.get("ENABLE_LOGS"));
const LOGS_PATH = Deno.env.get("LOGS_FOLDER_PATH");
const LOGS_ALIAS = Deno.env.get("LOGS_ALIAS");

let logFileHandle: Deno.FsFile | null = null;
let logFilePath: string | null = null;
let logsDirReady = false;
const encoder = new TextEncoder();

function getYYYYMMDD(separator = "") {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}${separator}${month}${separator}${day}`;
}

function closeLogFile() {
  try {
    logFileHandle?.close();
  } catch {
    // Ignore close errors.
  }

  logFileHandle = null;
  logFilePath = null;
}

function appendLogLine(logFile: string, content: string) {
  try {
    if (!logsDirReady && LOGS_PATH) {
      Deno.mkdirSync(LOGS_PATH, { recursive: true });
      logsDirReady = true;
    }

    if (!logFileHandle || logFilePath !== logFile) {
      closeLogFile();
      logFileHandle = Deno.openSync(logFile, { append: true, create: true });
      logFilePath = logFile;
    }

    const bytes = encoder.encode(content + "\n");
    let written = 0;

    while (written < bytes.length) {
      written += logFileHandle.writeSync(bytes.subarray(written));
    }
  } catch (error) {
    closeLogFile();

    try {
      console.error(
        `[mcpb] Failed to write log: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    } catch {
      // Never let logging break the application.
    }
  }
}

export function writeLog(
  line: string | object,
  type: LogLevel = LogLevel.DEBUG,
) {
  if (!LOGS_PATH || !ENABLE_LOGS) {
    return;
  }

  if (typeof line === "object") {
    line = `\n${JSON.stringify(line, null, 2)}`;
  }

  if (LOGS_ALIAS) {
    line = `[${LOGS_ALIAS}] ${line}`;
  }

  line = `(${type}) ${line}`;

  const logFile = `${LOGS_PATH}/${getYYYYMMDD()}.log`;
  appendLogLine(logFile, line);
}
