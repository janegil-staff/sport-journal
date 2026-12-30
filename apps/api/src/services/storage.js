// apps/api/src/services/storage.js
// Where encrypted files are kept: DigitalOcean Spaces, or a local folder in development.
// Spaces speaks the S3 protocol, so another S3-compatible provider only needs new settings.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { AwsClient } from 'aws4fetch';
import { config } from '../config.js';

function spacesStorage({ endpoint, bucket, key, secret }) {
  const client = new AwsClient({ accessKeyId: key, secretAccessKey: secret, service: 's3', region: 'us-east-1' });

  async function send(method, path, body) {
    const response = await client.fetch(`${endpoint}/${bucket}/${path}`, {
      method,
      body,
      headers: body ? { 'Content-Type': 'application/octet-stream' } : {},
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new Error(`Storage answered ${response.status}`);
    return response;
  }

  return {
    async save(path, bytes) {
      await send('PUT', path, bytes);
    },
    async load(path) {
      return Buffer.from(await (await send('GET', path)).arrayBuffer());
    },
    async remove(path) {
      await send('DELETE', path);
    },
  };
}

function folderStorage(folder) {
  return {
    async save(path, bytes) {
      await mkdir(dirname(join(folder, path)), { recursive: true });
      await writeFile(join(folder, path), bytes);
    },
    load: (path) => readFile(join(folder, path)),
    remove: (path) => rm(join(folder, path), { force: true }),
  };
}

export const storage = config.spaces ? spacesStorage(config.spaces) : folderStorage(config.filesFolder);
