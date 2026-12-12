import { NeonApi } from './adapters/neon-api.js';

export type OperationsOutcome = 'finished' | 'failed' | 'timeout';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits (up to `timeoutMs`) for Neon operations; used for the quick ones. */
export async function waitForOperations(
  neon: NeonApi,
  operationIds: string[],
  timeoutMs = 25_000,
  pollMs = 1_000,
): Promise<OperationsOutcome> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const outcome = await checkOperations(neon, operationIds);
    if (outcome !== 'timeout') return outcome;
    if (Date.now() >= deadline) return 'timeout';
    await sleep(pollMs);
  }
}

/** One look: `timeout` here means "still running". */
export async function checkOperations(
  neon: NeonApi,
  operationIds: string[],
): Promise<OperationsOutcome> {
  const all = await Promise.all(
    operationIds.map((id) => neon.getOperation(id)),
  );
  if (all.some((o) => o.failed)) return 'failed';
  return all.every((o) => o.finished) ? 'finished' : 'timeout';
}
