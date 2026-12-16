import { Argument, Command, Option } from "commander";
import { addCommand } from "./src/commands/add.command.ts";
import { contextsInfoCommand } from "./src/commands/contexts-info.command.ts";
import { startMcpCommand } from "./src/commands/start-mcp.command.ts";
import { selfUpdateCommand } from "./src/commands/self-update.command.ts";
import { clearUpdateScriptFile } from "./src/utils/generate-update-script-file.util.ts";
import { validateVersion } from "./src/utils/validate-version.util.ts";
import { getVersion } from "./src/utils/get-version.util.ts";
import { initCommand } from "./src/commands/init.command.ts";
import { removeCommand } from "./src/commands/remove.command.ts";
import {
  installMcpCommand,
  InstallMCPTarget,
  McpScope,
} from "./src/commands/install-mcp.command.ts";
import { CONFIG_FILE_PATH } from "./src/constants/config-file-path.constant.ts";
import { ENV_FILE_PATH } from "./src/constants/env-file-path.constant.ts";

const program = new Command();
const version = getVersion();
const configOption = new Option(
  "-c, --config <path>",
  "Path to the config file.",
)
  .default(CONFIG_FILE_PATH);

const forceOption = new Option(
  "-f, --force",
  "Forces the action.",
);

const minDependencyAgeOption = new Option(
  "--min-dep-age, --minimum-dependency-age <value>",
  "Minimum age for npm/JSR dependencies. Defaults to `0` (disabled) so contexts with recently published dependencies keep loading. Accepts minutes, ISO-8601 durations, RFC3339 timestamps, or `0` to disable it (e.g. `120`, `P2D`, `0`).",
);

const envValuesOption = new Option(
  "--env-values <values>",
  "Comma-separated KEY=value pairs to set in the context environment section.",
);

const createEnvOption = new Option(
  "--create-env",
  `Creates a \`${ENV_FILE_PATH}\` environment file and links it in the config file if it does not exist.`,
);

clearUpdateScriptFile();
await validateVersion();

program
  .version(`v${version}`, "-v, --version", "Get the current version.");

program
  .command("init")
  .description("Initialize the MCPB CLI project.")
  .option(
    "--with-claude",
    "Injects the MCPB prompt to `CLAUDE.md` file.",
    Boolean,
  )
  .addOption(createEnvOption)
  .action(initCommand);

program
  .command("self-update")
  .description("Update the MCPB CLI tool.")
  .action(selfUpdateCommand);

// program
//   .addOption(new Option('--connect-to <target>', 'Connects the MCPB MCP server to an AI tool.').choices(['ClaudeCode', 'OpenCode']))

const closeInQuotes = (text: string) => `\`${text}\``;
const connectToChoises = Object.values(InstallMCPTarget);
const availableTargets = connectToChoises.map(closeInQuotes).join(", ");
const scopeChoises = Object.values(McpScope);
const scopeOption = new Option(
  "--scope <scope>",
  `The scope where the MCP will be installed.`,
)
  .default(McpScope.PROJECT)
  .choices(scopeChoises);

program
  .command("install-mcp")
  .addArgument(new Argument("target").choices(connectToChoises))
  .description(
    `Installs the MCPB MCP server to an AI tool.\nAvailable targets: ${availableTargets}.`,
  )
  .option("--mcp-name <name>", "The name of the MCP server.")
  .addOption(scopeOption)
  .addOption(createEnvOption)
  .addOption(minDependencyAgeOption)
  .action(installMcpCommand);

program
  .command("add <source>")
  .description(
    "Install a new context from a slug or GitHub URL. Supports GitHub HTTPS, SSH, and github:// URIs.",
  )
  .addOption(configOption)
  .addOption(forceOption)
  .addOption(envValuesOption)
  .addOption(minDependencyAgeOption)
  .action(addCommand);

program
  .command("remove <slug>")
  .description(
    "Remove an installed context by slug. Deletes context files, removes the import entry, and cleans up the AGENTS.md section.",
  )
  .addOption(configOption)
  .action(removeCommand);

program
  .command("contexts-info")
  .description(
    "Displays information about all installed contexts, tools, prompts, resources, names, versions, and permissions.",
  )
  .addOption(configOption)
  .addOption(minDependencyAgeOption)
  .action(contextsInfoCommand);

program
  .command("start-mcp")
  .addOption(configOption)
  .addOption(minDependencyAgeOption)
  .description(
    "Initializes the MCP server with all the previously installed contexts.",
  )
  .action(startMcpCommand);

try {
  await program.parseAsync();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);

  console.error(`error: ${message}`);
  Deno.exit(1);
}
