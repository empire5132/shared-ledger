// Background refreshes share one request. A refresh after a write queues one
// additional pass so an older in-flight response cannot hide the saved result.
export function createRefreshController(load: () => Promise<void>) {
  let running: Promise<void> | null = null;
  let queued = false;
  return (afterWrite = false): Promise<void> => {
    if (running) {
      queued ||= afterWrite;
      return running;
    }
    running = Promise.resolve().then(async () => {
      do {
        queued = false;
        await load();
      } while (queued);
    }).finally(() => { running = null; queued = false; });
    return running;
  };
}
