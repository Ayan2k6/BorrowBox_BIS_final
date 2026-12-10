import { createApp } from './server/app.js';
import { runtimeConfig } from './server/config.js';

const config = runtimeConfig();
const { server, db } = await createApp(config);
server.listen(config.port, config.host, () => {
  console.log(`BorrowBox is listening on ${config.host}:${config.port}`);
  if (config.demo) console.log('Local demo: ayan@borrowbox.test / BorrowBox24!');
  console.log('Stop the server with Ctrl+C.');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(async () => { (await db.close()); process.exit(0); }));
}
