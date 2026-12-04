/** How long the driver waits to find a reachable server before failing an operation. */
export const SERVER_SELECTION_TIMEOUT_MS = 5_000;

/** Kept small: each serverless instance holds its own pool. */
export const MAX_POOL_SIZE = 10;

/** Startup connection retries performed by @nestjs/mongoose before the app fails. */
export const CONNECTION_RETRY_ATTEMPTS = 3;
export const CONNECTION_RETRY_DELAY_MS = 2_000;

export type DatabaseStatus =
  'disconnected' | 'connected' | 'connecting' | 'disconnecting';

/** Mongoose `Connection#readyState` values (mongoose.ConnectionStates). */
export const DATABASE_STATUS_BY_READY_STATE: Readonly<
  Record<number, DatabaseStatus>
> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};
