/**
 * Wakes the indexing worker when there is something to index. Kept apart from
 * the worker so the upload code can call it without a circular import.
 */
let listener: (() => void) | null = null;

export function onIngestionWake(callback: (() => void) | null) {
  listener = callback;
}

export function wakeIngestionWorker() {
  listener?.();
}
