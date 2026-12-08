import { execFileSync } from 'node:child_process';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    /** The throwaway replica set every integration test file connects to. */
    mongoUri: string;
  }
}

/** The mongod on PATH, if there is one, so a machine with MongoDB downloads nothing. */
function mongodOnPath(): string | undefined {
  try {
    const path = execFileSync('which', ['mongod'], { encoding: 'utf8' });
    return path.trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Starts a single-node replica set (so transactions work) in a temporary
 * directory on a free port, once for the whole run, and removes it after.
 * It uses MONGOMS_SYSTEM_BINARY or the mongod on PATH; without either, it
 * downloads mongod (about 100 MB, cached in ~/.cache/mongodb-binaries).
 */
export default async function setup(project: TestProject) {
  const systemBinary = process.env.MONGOMS_SYSTEM_BINARY ?? mongodOnPath();
  // Any recent mongod will do; don't warn that it isn't the default version.
  if (systemBinary) process.env.MONGOMS_SYSTEM_BINARY_VERSION_CHECK ??= 'false';
  const replSet = await MongoMemoryReplSet.create({
    binary: systemBinary ? { systemBinary } : {},
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  project.provide('mongoUri', replSet.getUri());

  return async () => {
    await replSet.stop();
  };
}
