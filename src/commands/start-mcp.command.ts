import { StdioTransport } from "@mcpbay/easy-mcp-server/transports";
import { McpServerContext } from "../classes/mcp-server-context.class.ts";
import { EasyMCPServer } from "@mcpbay/easy-mcp-server";
import { loadContextsFromConfigFile } from "../utils/load-contexts-from-config-file.util.ts";
import { writeLog } from "../utils/write-log.util.ts";

export async function startMcpCommand(
  options: { config: string; minimumDependencyAge?: string },
) {
  const { config: configPath, minimumDependencyAge: minDepAge } = options;
  try {
    const contexts = await loadContextsFromConfigFile(configPath, false, {
      minDepAge,
    });

    writeLog(contexts);

    const context = new McpServerContext(contexts, { minDepAge });
    const transport = new StdioTransport();
    const mcpServer = new EasyMCPServer(transport, context, {});

    await mcpServer.start();
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));

    writeLog(err.message);
    writeLog(err.cause as string);
    writeLog(err.stack as string);

    console.error(`error: ${err.message}`);
    if (err.stack) {
      console.error(err.stack);
    }

    Deno.exit(1);
  }
}
