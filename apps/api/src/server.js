// apps/api/src/server.js
import { app } from './app.js';
import { config } from './config.js';
import { connect, disconnect } from './db.js';

await connect(config.mongoUri);
const server = app.listen(config.port, (error) => {
  if (error) throw error;
  console.log(`API running on port ${config.port}`);
});

process.on('SIGTERM', () => server.close(disconnect));
