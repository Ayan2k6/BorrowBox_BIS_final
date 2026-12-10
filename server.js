import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './server/app.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const port = Number(process.env.PORT || 3000);
const { server, db } = await createApp({ databasePath: resolve(root, 'data/borrowbox.sqlite') });
server.listen(port, '127.0.0.1', () => {
  console.log(`BorrowBox is running at http://localhost:${port}`);
  console.log('Demo: ayan@borrowbox.test / BorrowBox24!');
  console.log('Stop the server with Ctrl+C.');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => { db.close(); process.exit(0); }));
}
