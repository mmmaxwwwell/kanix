/**
 * Collision detection Web Worker (FR-280, FR-284, FR-285).
 *
 * Accepts IC-003 messages: { type: 'check', id, pairs }
 * Returns: { type: 'result', id, collisions, indeterminate }
 *
 * Each pair is checked for mesh-vs-mesh intersection using three-mesh-bvh.
 * STL geometries are fetched and cached in-worker. MeshBVH is built once
 * per unique geometry (keyed by stlUrl).
 */

import * as THREE from "three";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { MeshBVH } from "three-mesh-bvh";

// ---------------------------------------------------------------------------
// IC-003 types
// ---------------------------------------------------------------------------

interface MeshSpec {
  id: string;
  stlUrl: string;
  transform: { translation: [number, number, number]; rotation: [number, number, number] };
}

interface CheckMessage {
  type: "check";
  id: string;
  pairs: Array<{ a: MeshSpec; b: MeshSpec }>;
}

interface Collision {
  a: string;
  b: string;
  bbox: [number, number, number, number, number, number]; // minX,minY,minZ,maxX,maxY,maxZ
}

interface ResultMessage {
  type: "result";
  id: string;
  collisions: Collision[];
  indeterminate: string[];
}

// ---------------------------------------------------------------------------
// In-worker caches
// ---------------------------------------------------------------------------

const geometryCache = new Map<string, THREE.BufferGeometry>();
const bvhCache = new Map<string, MeshBVH>();
const loader = new STLLoader();

async function fetchGeometry(stlUrl: string): Promise<THREE.BufferGeometry> {
  const cached = geometryCache.get(stlUrl);
  if (cached) return cached;

  const response = await fetch(stlUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch STL: ${stlUrl} (${response.status})`);
  }
  const buffer = await response.arrayBuffer();
  const geometry = loader.parse(buffer);
  geometryCache.set(stlUrl, geometry);
  return geometry;
}

function getBVH(stlUrl: string, geometry: THREE.BufferGeometry): MeshBVH {
  const cached = bvhCache.get(stlUrl);
  if (cached) return cached;

  const bvh = new MeshBVH(geometry);
  bvhCache.set(stlUrl, bvh);
  return bvh;
}

// ---------------------------------------------------------------------------
// Transform helpers
// ---------------------------------------------------------------------------

function buildMatrix(spec: MeshSpec): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  const [tx, ty, tz] = spec.transform.translation;
  const [rx, ry, rz] = spec.transform.rotation;
  const euler = new THREE.Euler(rx, ry, rz, "XYZ");
  const quat = new THREE.Quaternion().setFromEuler(euler);
  m.compose(new THREE.Vector3(tx, ty, tz), quat, new THREE.Vector3(1, 1, 1));
  return m;
}

/**
 * Compute the AABB intersection of two bounding boxes — the region where
 * the collision is happening, suitable for visualization (FR-284).
 */
function computeOverlapBbox(
  geoA: THREE.BufferGeometry,
  matA: THREE.Matrix4,
  geoB: THREE.BufferGeometry,
  matB: THREE.Matrix4,
): [number, number, number, number, number, number] {
  const boxA = new THREE.Box3().setFromBufferAttribute(geoA.getAttribute("position") as THREE.BufferAttribute).applyMatrix4(matA);
  const boxB = new THREE.Box3().setFromBufferAttribute(geoB.getAttribute("position") as THREE.BufferAttribute).applyMatrix4(matB);
  const overlap = boxA.intersect(boxB);
  return [overlap.min.x, overlap.min.y, overlap.min.z, overlap.max.x, overlap.max.y, overlap.max.z];
}

// ---------------------------------------------------------------------------
// Per-pair collision check with timeout (FR-285)
// ---------------------------------------------------------------------------

const PAIR_TIMEOUT_MS = 5_000;

async function checkPair(
  a: MeshSpec,
  b: MeshSpec,
): Promise<{ collision: Collision | null; indeterminate: boolean }> {
  const work = async (): Promise<Collision | null> => {
    const [geoA, geoB] = await Promise.all([fetchGeometry(a.stlUrl), fetchGeometry(b.stlUrl)]);
    const bvhA = getBVH(a.stlUrl, geoA);

    const matA = buildMatrix(a);
    const matB = buildMatrix(b);

    // intersectsGeometry needs a matrix that transforms geometry B into
    // geometry A's local space: inverseA * matB
    const matAInv = matA.clone().invert();
    const bToA = matAInv.clone().multiply(matB);

    // Temporarily assign the BVH to geometry A so intersectsGeometry works
    (geoA as any).boundsTree = bvhA;

    const hit = bvhA.intersectsGeometry(geoB, bToA);

    if (!hit) return null;

    const bbox = computeOverlapBbox(geoA, matA, geoB, matB);
    return { a: a.id, b: b.id, bbox };
  };

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve({ collision: null, indeterminate: true });
    }, PAIR_TIMEOUT_MS);

    work()
      .then((collision) => {
        clearTimeout(timer);
        resolve({ collision, indeterminate: false });
      })
      .catch(() => {
        clearTimeout(timer);
        resolve({ collision: null, indeterminate: true });
      });
  });
}

// ---------------------------------------------------------------------------
// Message handler (FR-285 — async)
// ---------------------------------------------------------------------------

self.onmessage = async (e: MessageEvent<CheckMessage>) => {
  const msg = e.data;
  if (msg.type !== "check") return;

  const collisions: Collision[] = [];
  const indeterminate: string[] = [];

  // Process pairs concurrently per FR-285
  const results = await Promise.all(
    msg.pairs.map(({ a, b }) => checkPair(a, b)),
  );

  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    if (r.indeterminate) {
      const pair = msg.pairs[i];
      indeterminate.push(`${pair.a.id}:${pair.b.id}`);
    } else if (r.collision) {
      collisions.push(r.collision);
    }
  }

  const result: ResultMessage = {
    type: "result",
    id: msg.id,
    collisions,
    indeterminate,
  };

  self.postMessage(result);
};
