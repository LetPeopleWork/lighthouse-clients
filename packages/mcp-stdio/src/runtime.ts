import {
  StdioServerTransport,
  serveStdio,
} from "@modelcontextprotocol/server/stdio";
import { createLocalLighthouseMcpServer } from "./localServer";

export { createLocalVoterKeyStore } from "./localServer";

export const runMcpStdioRuntime = async (
  env: NodeJS.ProcessEnv = process.env,
): Promise<number> => {
  const server = await createLocalLighthouseMcpServer(env);
  if (server === null) {
    return 1;
  }

  const connection = serveStdio(() => server, {
    transport: new StdioServerTransport(),
  });

  const closeServer = async () => {
    try {
      await connection.close();
    } catch {
      // Ignore cleanup failures on process termination.
    }
  };

  process.on("SIGINT", () => {
    void closeServer().then(() => {
      process.exit(0);
    });
  });

  process.on("SIGTERM", () => {
    void closeServer().then(() => {
      process.exit(0);
    });
  });

  return 0;
};
