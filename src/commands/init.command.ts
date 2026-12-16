import { MdManager } from "../classes/md-manager.class.ts";
import { LOAD_CONTEXTS_TOOL_NAME } from "../constants/load-contexts-tool-name.constant.ts";
import { checkConfigFileExists } from "../utils/check-config-file-exists.util.ts";
import { exists } from "../utils/exists.util.ts";
import { getAgentsMdPath } from "../utils/get-agents-md-path.util.ts";
import { getClaudeMdPath } from "../utils/get-claude-md-path.util.ts";
import { saveConfiFile } from "../utils/save-config-file.util.ts";
import { setupEnvFile } from "../utils/setup-env-file.util.ts";

const DEFAULT_AGENTS_MD_CONTENT = `
Before any task you will perform execute the following guidelines:
1. Always check the tools before start your tasks, MCPBay has a required tool to execute before each task, it is called \`${LOAD_CONTEXTS_TOOL_NAME}\`.
2. Always check the resources description to check if you need to read some of them for the task.
`.trim();

const CLAUDE_MD_REQUIRED_PROMPT_CONTENT = `
- Read the \`AGENTS.md\` file and follow its instructions.
`.trim();

function isMDPresent(mdPath: string) {
  const isAgentsMdPresent = exists(mdPath);

  return isAgentsMdPresent;
}

export function initCommand(options: Record<string, unknown>) {
  const withClaude = "withClaude" in options;
  const createEnv = "createEnv" in options;
  const agentsMdPath = getAgentsMdPath();
  const claudeMdPath = getClaudeMdPath();
  const isClaudeMdPresent = isMDPresent(claudeMdPath);
  const mdManager = new MdManager(agentsMdPath);

  mdManager.creteIfNotExists().updateOrCreateSection(
    "CRITICAL MCPB MCP GUIDELINES",
    DEFAULT_AGENTS_MD_CONTENT,
    {
      onCreated: (section) =>
        console.log(`Section '${section.title}' added to 'AGENTS.md' file.`),
      onSameContent: (section) =>
        console.log(
          `Section '${section.title}' in 'AGENTS.md' already contains the required prompt to work correctly.`,
        ),
      onUpdated: (section) =>
        console.log(
          `Section '${section.title}' in 'AGENTS.md' updated and required prompt content added.`,
        ),
    },
  );

  if (withClaude) {
    const mdManager = new MdManager(claudeMdPath);

    mdManager.creteIfNotExists().updateOrCreateSection(
      "CRITICAL MCPB MCP GUIDELINES",
      CLAUDE_MD_REQUIRED_PROMPT_CONTENT,
      {
        onCreated: (section) =>
          console.log(`Section '${section.title}' added to 'CLAUDE.md' file.`),
        onSameContent: (section) =>
          console.log(
            `Section '${section.title}' in 'CLAUDE.md' already contains the required prompt to work correctly.`,
          ),
        onUpdated: (section) =>
          console.log(
            `Section '${section.title}' in 'CLAUDE.md' updated and required prompt content added.`,
          ),
      },
    );
  } else {
    if (isClaudeMdPresent) {
      console.log("CLAUDE.md file detected!");
      console.log(
        "Run the `mcpb init --with-claude` to update the CLAUDE.md file and make it work with MCPB correctly.",
      );
      console.log("");
    }
  }

  try {
    checkConfigFileExists();
    console.log("MCPB CLI project already initialized.");
  } catch {
    if (!createEnv) {
      saveConfiFile({ imports: {} });
    }

    console.log("MCPB CLI project initialized!");
    console.log("");
    console.log("Check the marketplace to start using contexts:");
    console.log("https://mcpbay.io/marketplace");
    console.log("");
    console.log(
      "You can start importing contexts using the `mcpb add` command.",
    );
    console.log("");
    console.log(
      "If you didn't install the MCPB MCP server on your AI tool, you can install it using the `mcpb install-mcp` command.",
    );
    console.log("For Claude Code: `mcpb install-mcp claudecode`");
  }

  if (createEnv) {
    setupEnvFile();
  }
}
