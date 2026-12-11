// Read-only backup of the whole database before the evaluation seed runs.
//
//   node --env-file=.env dist/evaluation/evaluation.backup.js --out <folder>
//
// Writes one file per collection (<collection>.ejson, one Extended JSON document per line, so types
// such as ObjectId and Date survive) plus manifest.json with the document counts. It only reads.
// Restoring is a separate, manual step (e.g. mongoimport --mode=insert per file) and needs approval.

import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { createConnection, mongo } from 'mongoose';

class BackupError extends Error {}

async function main() {
  const argv = process.argv.slice(2);
  const i = argv.indexOf('--out');
  const parent = i >= 0 ? argv[i + 1] : undefined;
  if (!parent) throw new BackupError('Pass --out <folder> (outside the repository).');
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new BackupError('Set MONGODB_URI before running the backup.');

  const folder = path.join(parent, `backup-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  fs.mkdirSync(folder, { recursive: true });

  const connection = createConnection();
  try {
    await connection.openUri(uri, { serverSelectionTimeoutMS: 10000 });
    const db = connection.db!;
    const manifest: Record<string, number> = {};
    const collections = (await db.listCollections({}, { nameOnly: true }).toArray())
      .map((c) => c.name)
      .filter((name) => !name.startsWith('system.'))
      .sort();
    for (const name of collections) {
      const file = fs.createWriteStream(path.join(folder, `${name}.ejson`));
      let count = 0;
      for await (const doc of db.collection(name).find({})) {
        file.write(mongo.BSON.EJSON.stringify(doc, { relaxed: false }) + '\n');
        count++;
      }
      await new Promise<void>((resolve, reject) => file.end((error?: Error | null) => (error ? reject(error) : resolve())));
      manifest[name] = count;
      console.log(`${name}: ${count} documents`);
    }
    fs.writeFileSync(
      path.join(folder, 'manifest.json'),
      JSON.stringify({ createdAt: new Date().toISOString(), database: db.databaseName, collections: manifest }, null, 2),
    );
    console.log(`Backup written to ${folder}`);
  } finally {
    await connection.destroy();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error instanceof BackupError ? error.message : `Backup failed: ${(error as Error).message}`);
    process.exitCode = 1;
  });
}
