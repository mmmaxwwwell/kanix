import { describe, it, expect } from 'vitest';
import {
  apply,
  invert,
  type EditorState,
  type Action,
} from '../../src/lib/editor/actions';
import type {
  Module,
  Belt,
  Plate,
  HoleSpec,
  AttachmentPlacement,
  SingleSlot,
  GroupSlot,
  Slot,
} from '../../src/lib/editor/types';

// -- Seeded PRNG (mulberry32) --

function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// -- Helpers --

function hole(name: string, x: number, y: number): HoleSpec {
  return { name, x, y, z: 0, normal: [0, 0, 1], boltSize: 'M3' };
}

function makePlate(): Plate {
  return {
    kind: 'plate',
    slug: 'plate-3x2-test',
    name: 'Test Plate',
    grid: '3x2',
    thickness: 5.3,
    beltWidth: 38,
    scadFile: 'scad/test.scad',
    stlFile: 'test.stl',
    holes: [hole('bolt_1_1', 0, 0), hole('bolt_2_1', 10, 0)],
    beltMountHoles: [hole('belt_1', 5, -5)],
  };
}

function makeModule(id: string): Module {
  return {
    id,
    name: `Module ${id}`,
    mount: makePlate(),
    attachments: [
      {
        attachmentSlug: 'att-a',
        originCell: { row: 0, col: 0 },
        rotation: 0,
      },
    ],
  };
}

function makeInitialState(): EditorState {
  return {
    modules: [makeModule('mod-1'), makeModule('mod-2'), makeModule('mod-3')],
    belt: {
      slug: 'belt-test',
      name: 'Test Belt',
      width: 38,
      slots: [
        { kind: 'single', moduleId: 'mod-1', angleDeg: 0 },
        { kind: 'single', moduleId: 'mod-2', angleDeg: 90 },
        { kind: 'single', moduleId: 'mod-3', angleDeg: 180 },
      ],
    },
  };
}

const ROTATIONS: Array<0 | 90 | 180 | 270> = [0, 90, 180, 270];

function pick<T>(arr: T[], rand: () => number): T {
  return arr[Math.floor(rand() * arr.length)];
}

function randInt(rand: () => number, min: number, max: number): number {
  return Math.floor(rand() * (max - min + 1)) + min;
}

let moduleCounter = 100;

/**
 * Generate a random but valid action for the given state.
 * The action must be applicable (valid indices, non-empty targets).
 */
function randomAction(state: EditorState, rand: () => number): Action {
  const modulesWithAttachments = state.modules.filter(
    (m) => m.attachments.length > 0
  );
  const singleSlots: number[] = [];
  const groupSlots: number[] = [];
  for (let i = 0; i < state.belt.slots.length; i++) {
    if (state.belt.slots[i].kind === 'single') singleSlots.push(i);
    else groupSlots.push(i);
  }

  // Build list of candidate action types based on state
  type ActionType = Action['type'];
  const candidates: ActionType[] = [];

  // Always available
  candidates.push('placeAttachment', 'addModule', 'placeSlot');

  if (modulesWithAttachments.length > 0) {
    candidates.push(
      'removeAttachment',
      'rotateAttachment',
      'swapVariant',
      'moveAttachment'
    );
  }
  if (state.modules.length > 1) {
    candidates.push('removeModule');
  }
  if (state.belt.slots.length > 1) {
    candidates.push('removeSlot');
  }
  if (state.belt.slots.length > 0) {
    candidates.push('changeSlotAngle');
  }
  if (singleSlots.length >= 2) {
    candidates.push('createGroup');
  }
  if (groupSlots.length > 0) {
    candidates.push('dissolveGroup');
  }

  const actionType = pick(candidates, rand);

  switch (actionType) {
    case 'placeAttachment': {
      const mod = pick(state.modules, rand);
      const placement: AttachmentPlacement = {
        attachmentSlug: `att-${randInt(rand, 1, 5)}`,
        originCell: { row: randInt(rand, 0, 2), col: randInt(rand, 0, 3) },
        rotation: pick(ROTATIONS, rand),
      };
      return { type: 'placeAttachment', moduleId: mod.id, placement };
    }
    case 'removeAttachment': {
      const mod = pick(modulesWithAttachments, rand);
      const idx = randInt(rand, 0, mod.attachments.length - 1);
      return {
        type: 'removeAttachment',
        moduleId: mod.id,
        index: idx,
        placement: mod.attachments[idx],
      };
    }
    case 'rotateAttachment': {
      const mod = pick(modulesWithAttachments, rand);
      const idx = randInt(rand, 0, mod.attachments.length - 1);
      const prev = mod.attachments[idx].rotation;
      let next = pick(ROTATIONS, rand);
      while (next === prev) next = pick(ROTATIONS, rand);
      return {
        type: 'rotateAttachment',
        moduleId: mod.id,
        index: idx,
        previousRotation: prev,
        newRotation: next,
      };
    }
    case 'swapVariant': {
      const mod = pick(modulesWithAttachments, rand);
      const idx = randInt(rand, 0, mod.attachments.length - 1);
      const prev = mod.attachments[idx].variantId;
      const variants = [undefined, 'small', 'medium', 'large'];
      let next = pick(variants, rand);
      while (next === prev) next = pick(variants, rand);
      return {
        type: 'swapVariant',
        moduleId: mod.id,
        index: idx,
        previousVariantId: prev,
        newVariantId: next,
      };
    }
    case 'moveAttachment': {
      const mod = pick(modulesWithAttachments, rand);
      const idx = randInt(rand, 0, mod.attachments.length - 1);
      const prev = mod.attachments[idx].originCell;
      const newCell = {
        row: randInt(rand, 0, 2),
        col: randInt(rand, 0, 3),
      };
      return {
        type: 'moveAttachment',
        moduleId: mod.id,
        index: idx,
        previousCell: { ...prev },
        newCell,
      };
    }
    case 'addModule': {
      const id = `mod-gen-${++moduleCounter}`;
      return { type: 'addModule', module: makeModule(id) };
    }
    case 'removeModule': {
      const idx = randInt(rand, 0, state.modules.length - 1);
      return {
        type: 'removeModule',
        module: state.modules[idx],
        index: idx,
      };
    }
    case 'placeSlot': {
      const slot: SingleSlot = {
        kind: 'single',
        moduleId: pick(state.modules, rand).id,
        angleDeg: randInt(rand, 0, 359),
      };
      return { type: 'placeSlot', slot };
    }
    case 'removeSlot': {
      const idx = randInt(rand, 0, state.belt.slots.length - 1);
      return { type: 'removeSlot', index: idx, slot: state.belt.slots[idx] };
    }
    case 'changeSlotAngle': {
      const idx = randInt(rand, 0, state.belt.slots.length - 1);
      const prev = state.belt.slots[idx].angleDeg;
      const next = randInt(rand, 0, 359);
      return {
        type: 'changeSlotAngle',
        index: idx,
        previousAngle: prev,
        newAngle: next,
      };
    }
    case 'createGroup': {
      // Pick 2 random single slot indices
      const shuffled = [...singleSlots].sort(() => rand() - 0.5);
      const picked = shuffled.slice(0, 2).sort((a, b) => a - b);
      const originalSlots = picked.map(
        (i) => state.belt.slots[i] as SingleSlot
      );
      const group: GroupSlot = {
        kind: 'group',
        label: `Group-${randInt(rand, 1, 999)}`,
        candidateModuleIds: originalSlots.map((s) => s.moduleId),
        angleDeg: randInt(rand, 0, 359),
      };
      return {
        type: 'createGroup',
        slotIndices: picked,
        group,
        originalSlots,
      };
    }
    case 'dissolveGroup': {
      const gIdx = pick(groupSlots, rand);
      const group = state.belt.slots[gIdx] as GroupSlot;
      const replacements: SingleSlot[] = group.candidateModuleIds.map(
        (id) => ({
          kind: 'single' as const,
          moduleId: id,
          angleDeg: group.angleDeg,
        })
      );
      return {
        type: 'dissolveGroup',
        index: gIdx,
        group,
        replacements,
        originalIndices: replacements.map((_, i) => gIdx + i),
      };
    }
  }
}

describe('SC-010: undo-redo random action sequences', () => {
  const STEPS = 50;
  const SEED_COUNT = 120;

  for (let seed = 1; seed <= SEED_COUNT; seed++) {
    it(`seed ${seed}: ${STEPS}-step forward → undo → redo round-trip`, () => {
      // Reset module counter per test for determinism
      moduleCounter = seed * 1000;
      const rand = mulberry32(seed);
      const initial = makeInitialState();

      // Forward pass: apply 50 random actions, record each action and the
      // state it was generated against (so invert references are valid).
      const actions: Action[] = [];
      let current = initial;
      for (let i = 0; i < STEPS; i++) {
        const action = randomAction(current, rand);
        actions.push(action);
        current = apply(current, action);
      }
      const finalState = current;

      // Undo pass: apply inverse of each action in reverse order
      let undone = finalState;
      for (let i = actions.length - 1; i >= 0; i--) {
        undone = apply(undone, invert(actions[i]));
      }
      expect(undone).toEqual(initial);

      // Redo pass: re-apply all actions forward
      let redone = undone;
      for (const action of actions) {
        redone = apply(redone, action);
      }
      expect(redone).toEqual(finalState);
    });
  }
});
