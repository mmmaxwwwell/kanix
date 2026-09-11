/**
 * ModuleEditor3D — Three.js scene that replaces the top-down PlateEditor
 * grid with a real 3D viewport. The plate STL renders as the floor;
 * attachment STLs render on top at their placement positions. Bolt holes
 * on both plate and attachments are drawn as small spheres, color-coded by
 * snap alignment status. Clicking an attachment selects it, and while
 * selected, pointer drag translates it to the nearest cell — snap status
 * updates live and dispatches back through the editor store.
 *
 * Uses the same vanilla-Three pattern as STLViewer.astro:
 *   - Preact useEffect owns the scene lifecycle (no r3f wrapper).
 *   - Z-up to match OpenSCAD.
 *   - PerspectiveCamera(45°) with damping OrbitControls.
 *   - Auto-fit camera on the plate's bounding box.
 * Snap semantics come straight from snap.ts (≥2 aligned bolts, ±0.5mm).
 */
import { useEffect, useRef } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import type {
  Mount,
  Attachment,
  AttachmentPlacement,
  HoleSpec,
} from '../../lib/editor/types';
import type { Action } from '../../lib/editor/actions';
import { snap } from '../../lib/editor/snap';

export interface ModuleEditor3DProps {
  mount: Mount;
  moduleId: string;
  attachments: Attachment[];
  placements: AttachmentPlacement[];
  dispatch: (action: Action) => void;
}

/** Grid parse — mirrors PlateEditor's helper. */
function parseGrid(grid: string): { cols: number; rows: number } {
  const [cols, rows] = grid.split('x').map(Number);
  return { cols, rows };
}

/** Find a mount hole by cell (bolt_<col+1>_<row+1>). */
function mountHoleAtCell(mount: Mount, row: number, col: number): HoleSpec | undefined {
  const name = `bolt_${col + 1}_${row + 1}`;
  return mount.holes.find((h) => h.name === name);
}

/**
 * Convert a world-space (x, y) point on the plate plane to the nearest
 * mount cell, using each mount hole's own xy position. Returns the cell
 * whose hole is closest to the point.
 */
function nearestCell(
  mount: Mount,
  worldX: number,
  worldY: number,
): { row: number; col: number } {
  let best = { row: 0, col: 0 };
  let bestD2 = Infinity;
  const { cols, rows } = parseGrid(mount.grid);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const h = mountHoleAtCell(mount, r, c);
      if (!h) continue;
      const dx = h.x - worldX;
      const dy = h.y - worldY;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = { row: r, col: c };
      }
    }
  }
  return best;
}

/**
 * Load an STL file and return a promise resolving to its geometry. Uses the
 * same STLLoader as STLViewer.astro. Rejects on load error rather than
 * silently failing so callers can render a placeholder.
 */
function loadSTL(url: string): Promise<THREE.BufferGeometry> {
  return new Promise((resolve, reject) => {
    new STLLoader().load(
      url,
      (geometry) => {
        geometry.computeVertexNormals();
        resolve(geometry);
      },
      undefined,
      (err) => reject(err),
    );
  });
}

export default function ModuleEditor3D({
  mount,
  moduleId,
  attachments,
  placements,
  dispatch,
}: ModuleEditor3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const selectedIndex = useSignal<number>(-1);
  /**
   * Interaction mode:
   *   'view' — OrbitControls active for tilt/rotate/zoom; attachments not
   *            grabbable, so a click-drag pans the camera.
   *   'edit' — camera locked at a fixed top-down-ish angle; attachments are
   *            grabbable (click + drag moves them across cells).
   * Defaults to 'edit' so opening a module lands directly in a state where
   * you can grab attachments and move them; toggle to 'view' if you want to
   * orbit the scene.
   */
  const mode = useSignal<'view' | 'edit'>('edit');
  /** Cached snap results per placement index — read by save-gate + UI. */
  const snapResults = useSignal<Array<{ valid: boolean; alignedCount: number; totalCount: number }>>([]);
  // Refs to the running scene so the mode toggle can flip controls + camera
  // without rebuilding the whole scene.
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  /** Saved camera position from view mode, so leaving edit → view restores it. */
  const savedCamera = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  function applyMode(next: 'view' | 'edit') {
    const controls = controlsRef.current;
    const camera = cameraRef.current;
    if (!controls || !camera) return;
    if (next === 'edit') {
      // Save the view-mode camera state so switching back restores it.
      savedCamera.current = {
        pos: camera.position.clone(),
        target: controls.target.clone(),
      };
      // Snap to a fixed face-on edit view (in front of the wearer).
      const dist = 130;
      camera.position.set(0, dist, dist * 0.2);
      camera.lookAt(0, 0, 0);
      controls.target.set(0, 0, 0);
      controls.enabled = false;
    } else {
      controls.enabled = true;
      if (savedCamera.current) {
        camera.position.copy(savedCamera.current.pos);
        controls.target.copy(savedCamera.current.target);
      }
    }
    controls.update();
  }

  function toggleMode() {
    mode.value = mode.value === 'view' ? 'edit' : 'view';
    applyMode(mode.value);
  }

  // Compute snap results per placement (also used to gate Save).
  const results = placements.map((p) => {
    const att = attachments.find((a) => a.slug === p.attachmentSlug);
    if (!att) return { valid: false, alignedCount: 0, totalCount: 0 };
    const variant = p.variantId
      ? att.variants?.find((v) => v.id === p.variantId) ?? null
      : null;
    const r = snap(att, variant, mount, p.originCell, p.rotation);
    return { valid: r.valid, alignedCount: r.alignedCount, totalCount: r.totalCount };
  });
  snapResults.value = results;
  const allSnapped =
    placements.length > 0 && results.every((r) => r.valid);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // --- Scene / camera / renderer / controls ---
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0a0a);

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 480;

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 2000);
    camera.up.set(0, 0, 1);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.1;
    // Track for mode toggle. Initial enabled state follows the mode signal.
    controlsRef.current = controls;
    cameraRef.current = camera;
    controls.enabled = mode.value === 'view';

    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const d1 = new THREE.DirectionalLight(0xffffff, 1.0);
    d1.position.set(1, 1, 1);
    scene.add(d1);
    const d2 = new THREE.DirectionalLight(0xffffff, 0.4);
    d2.position.set(-1, -0.5, -1);
    scene.add(d2);

    // --- Coord system: "wearing view" ---
    // World Z-up (matches OpenSCAD). Camera is in front of the wearer, so
    // world +Y is "toward viewer" and world -Y is "into body". World X runs
    // across the wearer (belt-strap length direction), world Z is vertical.
    // Both plate and attachments carry SCAD's convention: +Y up-belt,
    // +X across belt, +Z outward from body. We remap those into the
    // wearing world with a plate rotation (X:+π/2, Z:π) that sends SCAD +Y
    // to world +Z, SCAD +Z to world +Y, and SCAD +X to world -X.

    // Plate + belt sizing constants (SCAD's plate_thickness is always 5mm;
    // mount.thickness on plates.ts is really the belt thickness historical
    // naming). Kept up top so the belt geometry can reference them.
    const scadPlateT = 5;
    const beltT = mount.kind === 'plate' ? mount.thickness : 6.5;
    const closedStackH = 2 * scadPlateT + beltT;
    const plateZOffset = -scadPlateT / 2;

    // Belt strap: horizontal ring seen edge-on. Runs along world X, 38mm
    // vertical (Z), 5.3mm thick front-to-back (Y). Placed in the belt gap
    // between the closed plate's front and back halves.
    const BELT_STRIP_LEN = 260;
    const beltGeom = new THREE.BoxGeometry(BELT_STRIP_LEN, beltT, mount.beltWidth);
    const beltMat = new THREE.MeshStandardMaterial({
      color: 0x1f1f1f,
      metalness: 0.05,
      roughness: 0.9,
    });
    const beltMesh = new THREE.Mesh(beltGeom, beltMat);
    // Belt gap center: between back plate (world Y=[scadPlateT+beltT,
    // 2·scadPlateT+beltT] after remap) and front plate. The gap Y-center
    // is scadPlateT + beltT/2.
    beltMesh.position.y = scadPlateT + beltT / 2;
    scene.add(beltMesh);
    // Amber highlight lines along the belt top + bottom edges.
    const beltEdgeMat = new THREE.LineBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.4,
    });
    for (const zOff of [mount.beltWidth / 2, -mount.beltWidth / 2]) {
      const pts = [
        new THREE.Vector3(-BELT_STRIP_LEN / 2, beltMesh.position.y, zOff),
        new THREE.Vector3(BELT_STRIP_LEN / 2, beltMesh.position.y, zOff),
      ];
      scene.add(
        new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), beltEdgeMat),
      );
    }

    // Grid guide behind the belt for spatial reference (in the world XZ
    // plane, which is now the "wall" plane).
    const grid = new THREE.GridHelper(400, 40, 0x262626, 0x171717);
    // Default GridHelper lies in XZ plane with Y up. We want the grid in
    // the XZ plane too (since world is Z-up here Y is "depth"). Rotate to
    // stand it up as a backdrop.
    grid.position.y = scadPlateT + beltT + scadPlateT + 20;
    scene.add(grid);

    // --- Materials ---
    const plateMat = new THREE.MeshStandardMaterial({
      color: 0x525252,
      metalness: 0.35,
      roughness: 0.55,
    });
    // Attachment tint depends on snap validity — clone per-attachment.
    const attValidMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      metalness: 0.1,
      roughness: 0.6,
    });
    const attInvalidMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      metalness: 0.1,
      roughness: 0.6,
    });
    const holeAlignedMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    const holeUnalignedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const mountHoleMat = new THREE.MeshBasicMaterial({ color: 0x9ca3af });

    const baseUrl = import.meta.env.BASE_URL;
    /** Root group so we can uniformly recenter around the plate. */
    const root = new THREE.Group();
    scene.add(root);

    /**
     * Registry keyed by placement index. `pivot` is the outer group whose
     * position is (mount hole world X, mount hole world Y, plate top Z) —
     * that's what drag updates. The mesh inside is translated by
     * (-anchor.x, -anchor.y) so the attachment's anchor hole ends up at the
     * pivot's origin (i.e. exactly under the mount hole). Rotation applies to
     * the pivot so we rotate around the anchor. `holesGroup` sits in root
     * (world space) and gets recomputed after every drag.
     */
    const attMeshes: Array<{ pivot: THREE.Group; mesh: THREE.Mesh; holesGroup: THREE.Group } | null> =
      placements.map(() => null);

    // --- Load plate STL (closed variant, rotated so mount face is up) ---
    // The SCAD closed variant does `rotate([0,180,0])` on the front plate
    // then translates it above the back plate — that puts the outer face
    // (bolt insertion / attachment mount side) pointing DOWN. We counter
    // that with a 180° world-Y rotation on the whole closed STL so the
    // front plate's mount face is on top again. The back plate flips too
    // but that's fine visually — the user cares about the attachment
    // mounting side facing up.
    const closedStl =
      mount.kind === 'plate' && mount.stlFile.endsWith('.stl')
        ? mount.stlFile.replace(/\.stl$/, '_closed.stl')
        : mount.stlFile;
    let cancelled = false;
    // SCAD's `plate_thickness` is a fixed 5mm across every preset — that's
    // the front/back plate slab thickness. Constants declared earlier in
    // the useEffect so belt sizing can reference them; re-imported here
    // for readability of the plate load block.
    loadSTL(`${baseUrl}models/${closedStl}`)
      .catch(() => loadSTL(`${baseUrl}models/${mount.stlFile}`))
      .then((geometry) => {
        if (cancelled) return;
        const plateMesh = new THREE.Mesh(geometry, plateMat);
        // Wearing view remap: (X:+π/2, Z:π) sends
        //   SCAD +X (across belt)   → world -X (right-mirrored, cosmetic)
        //   SCAD +Y (up-belt)       → world +Z (vertical up)
        //   SCAD +Z (outward)       → world +Y (toward viewer)
        plateMesh.rotation.set(Math.PI / 2, 0, Math.PI);
        // The closed-plate stack lives at SCAD Z=[0, closedStackH]. After
        // the remap that becomes world Y=[-closedStackH, 0]. Shift so the
        // front-plate outer face (SCAD Z=closedStackH, now world Y=0
        // after remap) actually lands at world Y=0 — attachments mount
        // there and extend +Y toward the camera.
        plateMesh.position.y = 0;
        root.add(plateMesh);

        // Mount holes visualization — spheres marking each plate mount
        // hole in world coords (using the same SCAD→world remap as the
        // plate). Placed slightly proud (+Y) of the front-plate outer
        // face so they read as "on the plate" from the camera.
        const mountHoles = new THREE.Group();
        for (const h of mount.holes) {
          const s = new THREE.Mesh(
            new THREE.SphereGeometry(1.4, 12, 12),
            mountHoleMat,
          );
          s.position.set(-h.x, closedStackH + 0.2, h.y);
          mountHoles.add(s);
        }
        root.add(mountHoles);

        // Auto-fit camera on the plate bounding box.
        geometry.computeBoundingBox();
        const box = geometry.boundingBox!;
        const size = new THREE.Vector3();
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z);
        const fov = camera.fov * (Math.PI / 180);
        const dist = (maxDim / (2 * Math.tan(fov / 2))) * 1.7;
        // Wearing view: camera in front of the wearer looking at the plate
        // face. Camera sits at +Y (in front) with a small elevation, camera
        // up is world +Z. Target the belt line so the plate + belt strap
        // are centered.
        const focusY = closedStackH * 0.6;
        camera.position.set(dist * 0.15, focusY + dist * 1.05, dist * 0.25);
        camera.lookAt(0, focusY, 0);
        controls.target.set(0, focusY, 0);
        controls.update();

        // Load and place each attachment.
        placements.forEach((p, i) => {
          const att = attachments.find((a) => a.slug === p.attachmentSlug);
          if (!att) return;
          const variant = p.variantId
            ? att.variants?.find((v) => v.id === p.variantId) ?? null
            : null;
          const stlPath = variant?.stlFile ?? att.stlFile;
          if (!stlPath) return;

          loadSTL(`${baseUrl}models/${stlPath}`)
            .then((attGeom) => {
              if (cancelled) return;
              const snapRes = snap(att, variant, mount, p.originCell, p.rotation);
              const mat = snapRes.valid ? attValidMat.clone() : attInvalidMat.clone();

              // Pivot at the mount hole in world; mesh inside is offset by
              // the anchor's attachment-local xy so the anchor hole ends up
              // AT the pivot origin (i.e. right at the mount hole). Rotation
              // on the pivot rotates the attachment around its anchor hole.
              const anchorHole = (variant ?? att).holes[0];
              const ax = anchorHole?.x ?? 0;
              const ay = anchorHole?.y ?? 0;

              // Mount hole in SCAD (plate-local) coords: xy on the plate
              // face, z on the front-plate outer face of the closed clip.
              const originHole = mountHoleAtCell(mount, p.originCell.row, p.originCell.col);
              const ox = originHole?.x ?? 0;
              const oy = originHole?.y ?? 0;
              // Wearing-view remap: SCAD (ox, oy, closedStackH) becomes
              // world (-ox, closedStackH, oy). Attachment pivot lands
              // exactly on the front-plate outer face at world Y = the
              // closed stack height. Attachment body extends +Y toward
              // the camera from here.
              const pivot = new THREE.Group();
              pivot.position.set(-ox, closedStackH, oy);
              // Rotation applied around the pivot's Y axis (which is now
              // the plate-normal direction) so the user's 0/90/180/270
              // still rotates in the mount face plane.
              pivot.rotation.y = -(p.rotation * Math.PI) / 180;

              // Attachment SCADs bake `rotate([90, 0, 0])` internally for
              // supportless printing. In STL that leaves anchors at
              // (ax, 0, ay) with mount-face normal -Y and body extending
              // -Y (in STL frame).
              // Wearing-view remap for attachments: rotate.z = π sends
              //   STL +X (SCAD +X, across belt)      → world -X (matches plate)
              //   STL +Y (SCAD -Z, "into plate")     → world -Y (into wearer)
              //   STL +Z (SCAD +Y, up-belt)          → world +Z (vertical up)
              // Anchor at STL (ax, 0, ay) becomes mesh (-ax, 0, ay) after
              // the Z rotation. Setting mesh.position = (ax, 0, -ay) then
              // parks the anchor at the pivot origin (world mount hole).
              const mesh = new THREE.Mesh(attGeom, mat);
              mesh.rotation.z = Math.PI;
              mesh.position.set(ax, 0, -ay);
              (mesh as unknown as { userData: Record<string, unknown> }).userData = {
                placementIndex: i,
              };
              pivot.add(mesh);
              root.add(pivot);

              // Hole visualization spheres: snap gives (worldX, worldY) in
              // the plate's 2D XY frame — remap through the same
              // (SCAD → world) that the plate uses so the dots land on the
              // front-plate outer face in world space.
              const holesGroup = new THREE.Group();
              for (const h of snapRes.holes) {
                const s = new THREE.Mesh(
                  new THREE.SphereGeometry(1.1, 12, 12),
                  h.aligned ? holeAlignedMat : holeUnalignedMat,
                );
                s.position.set(-h.worldX, closedStackH + 0.5, h.worldY);
                holesGroup.add(s);
              }
              root.add(holesGroup);
              attMeshes[i] = { pivot, mesh, holesGroup };
            })
            .catch((err) => {
              console.warn(`ModuleEditor3D: attachment STL failed (${stlPath})`, err);
            });
        });
      })
      .catch((err) => {
        console.error('ModuleEditor3D: plate STL failed', err);
      });

    // --- Pointer picking (select + drag-to-cell) ---
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    /**
     * Drag projection plane — the front-plate outer face. In the wearing
     * coord system this is the plane Y = closedStackH with normal +Y.
     */
    const platePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -closedStackH);

    let dragging = false;
    let draggedIndex = -1;

    function setPointer(e: PointerEvent) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    }

    function pickAttachment(): number {
      raycaster.setFromCamera(pointer, camera);
      // Attachment meshes now live inside pivot groups. Make sure every
      // world matrix in the tree is current before the raycaster tests
      // triangles — otherwise the ray is checked against stale positions
      // (esp. when placements/pivots were just added).
      scene.updateMatrixWorld(true);
      const meshes = attMeshes
        .map((m) => m?.mesh)
        .filter((m): m is THREE.Mesh => !!m);
      // Recursive because the mesh sits under a pivot Group; walking the
      // subtree ensures the mesh geometry is tested through the pivot's
      // world transform.
      const hits = raycaster.intersectObjects(meshes, true);
      if (!hits.length) return -1;
      // Walk up to the mesh that carries the placementIndex userData (the
      // hit target may be a descendant of the mesh in the future).
      let obj: THREE.Object3D | null = hits[0].object;
      while (obj) {
        const ud = (obj as unknown as { userData: Record<string, unknown> }).userData;
        if (typeof ud.placementIndex === 'number') return ud.placementIndex;
        obj = obj.parent;
      }
      return -1;
    }

    function pointerDown(e: PointerEvent) {
      // Only grab attachments in edit mode — view mode belongs to OrbitControls.
      if (mode.value !== 'edit') return;
      // Swallow the event before OrbitControls' bubble-phase listener sees it,
      // regardless of whether we ultimately grab something. Otherwise clicking
      // the plate (or empty air) in edit mode still starts a camera rotate.
      e.stopImmediatePropagation();
      e.preventDefault();
      setPointer(e);
      const idx = pickAttachment();
      if (idx < 0) return;
      selectedIndex.value = idx;
      dragging = true;
      draggedIndex = idx;
      renderer.domElement.setPointerCapture(e.pointerId);
    }

    function pointerMove(e: PointerEvent) {
      if (!dragging || draggedIndex < 0) return;
      setPointer(e);
      raycaster.setFromCamera(pointer, camera);
      const hit = new THREE.Vector3();
      const ok = raycaster.ray.intersectPlane(platePlane, hit);
      if (!ok) return;
      // hit is in world coords on the front-plate outer face (Y=closedStackH).
      // Reverse the SCAD→world remap to get the equivalent plate xy.
      const scadX = -hit.x;
      const scadY = hit.z;
      const cell = nearestCell(mount, scadX, scadY);
      const entry = attMeshes[draggedIndex];
      if (!entry) return;
      const newHole = mountHoleAtCell(mount, cell.row, cell.col);
      if (!newHole) return;
      entry.pivot.position.x = -newHole.x;
      entry.pivot.position.z = newHole.y;
    }

    function pointerUp(e: PointerEvent) {
      if (!dragging || draggedIndex < 0) {
        dragging = false;
        controls.enabled = true;
        return;
      }
      renderer.domElement.releasePointerCapture(e.pointerId);
      const entry = attMeshes[draggedIndex];
      if (!entry) {
        dragging = false;
        draggedIndex = -1;
        controls.enabled = true;
        return;
      }
      // Compute the resulting cell by reversing the wearing-view remap:
      // world (-x, closedStackH, y) corresponds to plate xy = (x_scad,
      // y_scad) = (-world.x, world.z).
      const cell = nearestCell(
        mount,
        -entry.pivot.position.x,
        entry.pivot.position.z,
      );
      const prev = placements[draggedIndex];
      if (prev && (prev.originCell.row !== cell.row || prev.originCell.col !== cell.col)) {
        dispatch({
          type: 'moveAttachment',
          moduleId,
          index: draggedIndex,
          previousCell: prev.originCell,
          newCell: cell,
        });
      }
      dragging = false;
      draggedIndex = -1;
      controls.enabled = true;
    }

    // Capture-phase pointerdown lets us intercept before OrbitControls'
    // bubble-phase listener starts a camera rotation.
    renderer.domElement.addEventListener('pointerdown', pointerDown, { capture: true });
    renderer.domElement.addEventListener('pointermove', pointerMove);
    renderer.domElement.addEventListener('pointerup', pointerUp);
    renderer.domElement.addEventListener('pointercancel', pointerUp);

    // --- Animate + resize ---
    let raf = 0;
    function tick() {
      raf = requestAnimationFrame(tick);
      controls.update();
      renderer.render(scene, camera);
    }
    tick();

    const ro = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', pointerDown, { capture: true } as EventListenerOptions);
      renderer.domElement.removeEventListener('pointermove', pointerMove);
      renderer.domElement.removeEventListener('pointerup', pointerUp);
      renderer.domElement.removeEventListener('pointercancel', pointerUp);
      renderer.dispose();
      container.removeChild(renderer.domElement);
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      });
    };
    // Rebuild the scene whenever the mount or placements change. Cheap enough
    // for the small module scale (≤ handful of attachments) and keeps state
    // dead simple.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mount.stlFile, placements.length, JSON.stringify(placements)]);

  return (
    <div class="module-editor-3d">
      <div class="module-editor-3d__viewport-wrap">
        <div
          ref={containerRef}
          class="module-editor-3d__viewport"
          data-mode={mode.value}
        />
        <div class="module-editor-3d__mode-toggle" role="group" aria-label="Interaction mode">
          <button
            type="button"
            class={`module-editor-3d__mode-btn${mode.value === 'view' ? ' module-editor-3d__mode-btn--active' : ''}`}
            aria-pressed={mode.value === 'view'}
            onClick={() => { if (mode.value !== 'view') toggleMode(); }}
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            View
          </button>
          <button
            type="button"
            class={`module-editor-3d__mode-btn${mode.value === 'edit' ? ' module-editor-3d__mode-btn--active' : ''}`}
            aria-pressed={mode.value === 'edit'}
            onClick={() => { if (mode.value !== 'edit') toggleMode(); }}
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
            </svg>
            Edit
          </button>
        </div>
      </div>
      <div class="module-editor-3d__status" aria-live="polite">
        {placements.length === 0 ? (
          <span>Tap the <strong>+</strong> button to add an attachment.</span>
        ) : mode.value === 'view' ? (
          <span>
            View mode — drag empty space to rotate the belt. Switch to Edit to move attachments.
          </span>
        ) : allSnapped ? (
          <span class="module-editor-3d__status--ok">
            All {placements.length} attachment{placements.length === 1 ? '' : 's'} snapped ✓
          </span>
        ) : (
          <span class="module-editor-3d__status--warn">
            {results.filter((r) => !r.valid).length} attachment(s) not snapped —
            drag them so ≥2 holes align with plate holes.
          </span>
        )}
      </div>
    </div>
  );
}
