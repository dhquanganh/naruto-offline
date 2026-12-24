import { loadConfig, loadDotEnv } from './config/env.js';
import { StartError, startServer, stopOnExit } from './start-server.js';

loadDotEnv();
try {
  const config = loadConfig();
  const { port, stop } = await startServer(config);
  stopOnExit(stop);
  console.log(`Mở launcher, hoặc trình duyệt tại http://${config.host}:${port}`);
} catch (err) {
  console.error(err instanceof StartError || err.isConfigError ? err.message : err);
  process.exit(1);
}
