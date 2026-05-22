/**
 * Lazy-loaded collision detection facade (FR-281).
 *
 * Wraps the Web Worker in a lazy singleton: the worker bundle is not
 * fetched until the first call to `validateCollisions`.  Subsequent
 * calls reuse the same worker instance.
 *
 * Produces / consumes IC-003 messages internally.
 */

// ---------------------------------------------------------------------------
// Public types (re-exported from the worker protocol for caller convenience)
// ---------------------------------------------------------------------------

export interface MeshSpec {
  id: string;
  stlUrl: string;
  transform: {
    translation: [number, number, number];
    rotation: [number, number, number];
  };
}

export interface CollisionResult {
  collisions: Array<{
    a: string;
    b: string;
    bbox: [number, number, number, number, number, number];
  }>;
  indeterminate: string[];
}

// ---------------------------------------------------------------------------
// Lazy worker singleton
// ---------------------------------------------------------------------------

let workerPromise: Promise<Worker> | null = null;

function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = Promise.resolve(
      new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }),
    );
  }
  return workerPromise;
}

// ---------------------------------------------------------------------------
// Request ID generator
// ---------------------------------------------------------------------------

let nextId = 0;
function generateId(): string {
  return `collision-${++nextId}-${Date.now()}`;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Validate collisions for a set of mesh pairs.
 *
 * On the first call the worker chunk is fetched lazily (FR-281).
 * Subsequent calls reuse the same worker.
 *
 * @param pairs - Array of mesh-spec pairs to check (IC-003 format).
 * @returns Collision results: detected collisions and indeterminate pairs.
 */
export async function validateCollisions(
  pairs: Array<{ a: MeshSpec; b: MeshSpec }>,
): Promise<CollisionResult> {
  if (pairs.length === 0) {
    return { collisions: [], indeterminate: [] };
  }

  const worker = await getWorker();
  const id = generateId();

  return new Promise<CollisionResult>((resolve) => {
    function handler(e: MessageEvent) {
      const data = e.data;
      if (data.type === "result" && data.id === id) {
        worker.removeEventListener("message", handler);
        resolve({
          collisions: data.collisions,
          indeterminate: data.indeterminate,
        });
      }
    }

    worker.addEventListener("message", handler);
    worker.postMessage({ type: "check", id, pairs });
  });
}

/**
 * Terminate the worker (for cleanup in tests or page teardown).
 * The next `validateCollisions` call will create a fresh worker.
 */
export function terminateWorker(): void {
  if (workerPromise) {
    workerPromise.then((w) => w.terminate()).catch(() => {});
    workerPromise = null;
  }
}
