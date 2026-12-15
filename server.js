import { createApp } from './server/app.js';
import { createLegacyServer } from './server/legacy-redirect.js';
import { runtimeConfig } from './server/config.js';

const config = runtimeConfig();
const { server, db } = config.legacyRedirectOrigin
  ? { server: createLegacyServer(config.legacyRedirectOrigin) }
  : await createApp(config);
server.listen(config.port, config.host, () => {
  console.log(`Ortaq Söre is listening on ${config.host}:${config.port}`);
  if (config.demo) console.log('Local demo mode is enabled.');
  console.log('Stop the server with Ctrl+C.');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(async () => { (await db?.close()); process.exit(0); }));
}
