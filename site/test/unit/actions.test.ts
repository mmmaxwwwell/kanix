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
} from '../../src/lib/editor/types';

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

function makeModule(id = 'mod-1'): Module {
  return {
    id,
    name: 'Test Module',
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

function makeBelt(): Belt {
  return {
    slug: 'belt-test',
    name: 'Test Belt',
    width: 38,
    slots: [
      { kind: 'single', moduleId: 'mod-1', angleDeg: 0 },
      { kind: 'single', moduleId: 'mod-2', angleDeg: 90 },
    ],
  };
}

function makeState(): EditorState {
  return {
    modules: [makeModule('mod-1'), makeModule('mod-2')],
    belt: makeBelt(),
  };
}

/** Deep-equal round-trip check: apply action, then apply its inverse. */
function assertRoundTrip(state: EditorState, action: Action) {
  const state2 = apply(state, action);
  const inverse = invert(action);
  const state3 = apply(state2, inverse);
  expect(state3).toEqual(state);
}

describe('actions', () => {
  describe('placeAttachment', () => {
    it('apply appends attachment to module', () => {
      const state = makeState();
      const placement: AttachmentPlacement = {
        attachmentSlug: 'att-b',
        originCell: { row: 1, col: 1 },
        rotation: 90,
      };
      const action: Action = {
        type: 'placeAttachment',
        moduleId: 'mod-1',
        placement,
      };
      const result = apply(state, action);
      expect(result.modules[0].attachments).toHaveLength(2);
      expect(result.modules[0].attachments[1]).toEqual(placement);
    });

    it('round-trips through invert', () => {
      const state = makeState();
      const action: Action = {
        type: 'placeAttachment',
        moduleId: 'mod-1',
        placement: {
          attachmentSlug: 'att-b',
          originCell: { row: 0, col: 1 },
          rotation: 270,
        },
      };
      assertRoundTrip(state, action);
    });
  });

  describe('removeAttachment', () => {
    it('apply removes attachment at index', () => {
      const state = makeState();
      const action: Action = {
        type: 'removeAttachment',
        moduleId: 'mod-1',
        index: 0,
        placement: state.modules[0].attachments[0],
      };
      const result = apply(state, action);
      expect(result.modules[0].attachments).toHaveLength(0);
    });

    it('round-trips through invert', () => {
      const state = makeState();
      const action: Action = {
        type: 'removeAttachment',
        moduleId: 'mod-1',
        index: 0,
        placement: state.modules[0].attachments[0],
      };
      assertRoundTrip(state, action);
    });
  });

  describe('rotateAttachment', () => {
    it('apply changes rotation', () => {
      const state = makeState();
      const action: Action = {
        type: 'rotateAttachment',
        moduleId: 'mod-1',
        index: 0,
        previousRotation: 0,
        newRotation: 180,
      };
      const result = apply(state, action);
      expect(result.modules[0].attachments[0].rotation).toBe(180);
    });

    it('round-trips through invert', () => {
      const state = makeState();
      const action: Action = {
        type: 'rotateAttachment',
        moduleId: 'mod-1',
        index: 0,
        previousRotation: 0,
        newRotation: 180,
      };
      assertRoundTrip(state, action);
    });
  });

  describe('swapVariant', () => {
    it('apply changes variantId', () => {
      const state = makeState();
      const action: Action = {
        type: 'swapVariant',
        moduleId: 'mod-1',
        index: 0,
        previousVariantId: undefined,
        newVariantId: 'small',
      };
      const result = apply(state, action);
      expect(result.modules[0].attachments[0].variantId).toBe('small');
    });

    it('round-trips through invert', () => {
      const state = makeState();
      const action: Action = {
        type: 'swapVariant',
        moduleId: 'mod-1',
        index: 0,
        previousVariantId: undefined,
        newVariantId: 'small',
      };
      assertRoundTrip(state, action);
    });
  });

  describe('moveAttachment', () => {
    it('apply changes cell', () => {
      const state = makeState();
      const action: Action = {
        type: 'moveAttachment',
        moduleId: 'mod-1',
        index: 0,
        previousCell: { row: 0, col: 0 },
        newCell: { row: 1, col: 2 },
      };
      const result = apply(state, action);
      expect(result.modules[0].attachments[0].originCell).toEqual({
        row: 1,
        col: 2,
      });
    });

    it('round-trips through invert', () => {
      const state = makeState();
      const action: Action = {
        type: 'moveAttachment',
        moduleId: 'mod-1',
        index: 0,
        previousCell: { row: 0, col: 0 },
        newCell: { row: 1, col: 2 },
      };
      assertRoundTrip(state, action);
    });
  });

  describe('addModule', () => {
    it('apply adds module to library', () => {
      const state = makeState();
      const newMod = makeModule('mod-3');
      const action: Action = { type: 'addModule', module: newMod };
      const result = apply(state, action);
      expect(result.modules).toHaveLength(3);
      expect(result.modules[2].id).toBe('mod-3');
    });

    it('round-trips through invert', () => {
      const state = makeState();
      const action: Action = { type: 'addModule', module: makeModule('mod-3') };
      assertRoundTrip(state, action);
    });
  });

  describe('removeModule', () => {
    it('apply removes module from library', () => {
      const state = makeState();
      const action: Action = {
        type: 'removeModule',
        module: state.modules[0],
        index: 0,
      };
      const result = apply(state, action);
      expect(result.modules).toHaveLength(1);
      expect(result.modules[0].id).toBe('mod-2');
    });

    it('round-trips through invert', () => {
      const state = makeState();
      const action: Action = {
        type: 'removeModule',
        module: state.modules[0],
        index: 0,
      };
      assertRoundTrip(state, action);
    });
  });

  describe('placeSlot', () => {
    it('apply adds slot to belt', () => {
      const state = makeState();
      const slot: SingleSlot = { kind: 'single', moduleId: 'mod-1', angleDeg: 180 };
      const action: Action = { type: 'placeSlot', slot };
      const result = apply(state, action);
      expect(result.belt.slots).toHaveLength(3);
      expect(result.belt.slots[2]).toEqual(slot);
    });

    it('round-trips through invert', () => {
      const state = makeState();
      const slot: SingleSlot = { kind: 'single', moduleId: 'mod-1', angleDeg: 180 };
      const action: Action = { type: 'placeSlot', slot };
      assertRoundTrip(state, action);
    });
  });

  describe('removeSlot', () => {
    it('apply removes slot at index', () => {
      const state = makeState();
      const action: Action = {
        type: 'removeSlot',
        index: 1,
        slot: state.belt.slots[1],
      };
      const result = apply(state, action);
      expect(result.belt.slots).toHaveLength(1);
      expect(result.belt.slots[0].angleDeg).toBe(0);
    });

    it('round-trips through invert', () => {
      const state = makeState();
      const action: Action = {
        type: 'removeSlot',
        index: 1,
        slot: state.belt.slots[1],
      };
      assertRoundTrip(state, action);
    });
  });

  describe('changeSlotAngle', () => {
    it('apply changes angle', () => {
      const state = makeState();
      const action: Action = {
        type: 'changeSlotAngle',
        index: 0,
        previousAngle: 0,
        newAngle: 45,
      };
      const result = apply(state, action);
      expect(result.belt.slots[0].angleDeg).toBe(45);
    });

    it('round-trips through invert', () => {
      const state = makeState();
      const action: Action = {
        type: 'changeSlotAngle',
        index: 0,
        previousAngle: 0,
        newAngle: 45,
      };
      assertRoundTrip(state, action);
    });
  });

  describe('createGroup', () => {
    it('apply replaces single slots with a group', () => {
      const state = makeState();
      const group: GroupSlot = {
        kind: 'group',
        label: 'Test Group',
        candidateModuleIds: ['mod-1', 'mod-2'],
        angleDeg: 45,
      };
      const action: Action = {
        type: 'createGroup',
        slotIndices: [0, 1],
        group,
        originalSlots: state.belt.slots as SingleSlot[],
      };
      const result = apply(state, action);
      expect(result.belt.slots).toHaveLength(1);
      expect(result.belt.slots[0].kind).toBe('group');
    });

    it('round-trips through invert', () => {
      const state = makeState();
      const group: GroupSlot = {
        kind: 'group',
        label: 'Test Group',
        candidateModuleIds: ['mod-1', 'mod-2'],
        angleDeg: 45,
      };
      const action: Action = {
        type: 'createGroup',
        slotIndices: [0, 1],
        group,
        originalSlots: state.belt.slots as SingleSlot[],
      };
      assertRoundTrip(state, action);
    });
  });

  describe('dissolveGroup', () => {
    it('apply replaces group with single slots', () => {
      const groupSlot: GroupSlot = {
        kind: 'group',
        label: 'Group',
        candidateModuleIds: ['mod-1', 'mod-2'],
        angleDeg: 90,
      };
      const state: EditorState = {
        modules: [makeModule('mod-1'), makeModule('mod-2')],
        belt: { slug: 'belt-test', name: 'Test', width: 38, slots: [groupSlot] },
      };
      const replacements: SingleSlot[] = [
        { kind: 'single', moduleId: 'mod-1', angleDeg: 0 },
        { kind: 'single', moduleId: 'mod-2', angleDeg: 90 },
      ];
      const action: Action = {
        type: 'dissolveGroup',
        index: 0,
        group: groupSlot,
        replacements,
        originalIndices: [0, 1],
      };
      const result = apply(state, action);
      expect(result.belt.slots).toHaveLength(2);
      expect(result.belt.slots[0].kind).toBe('single');
      expect(result.belt.slots[1].kind).toBe('single');
    });

    it('round-trips through invert', () => {
      const groupSlot: GroupSlot = {
        kind: 'group',
        label: 'Group',
        candidateModuleIds: ['mod-1', 'mod-2'],
        angleDeg: 90,
      };
      const state: EditorState = {
        modules: [makeModule('mod-1'), makeModule('mod-2')],
        belt: { slug: 'belt-test', name: 'Test', width: 38, slots: [groupSlot] },
      };
      const replacements: SingleSlot[] = [
        { kind: 'single', moduleId: 'mod-1', angleDeg: 0 },
        { kind: 'single', moduleId: 'mod-2', angleDeg: 90 },
      ];
      const action: Action = {
        type: 'dissolveGroup',
        index: 0,
        group: groupSlot,
        replacements,
        originalIndices: [0, 1],
      };
      assertRoundTrip(state, action);
    });
  });

  describe('all actions round-trip', () => {
    it('every action type applied then inverted restores original state', () => {
      const state = makeState();

      // Actions that work against the standard state (2 modules, 2 single slots)
      const standardActions: Action[] = [
        {
          type: 'placeAttachment',
          moduleId: 'mod-1',
          placement: { attachmentSlug: 'att-x', originCell: { row: 0, col: 1 }, rotation: 90 },
        },
        {
          type: 'removeAttachment',
          moduleId: 'mod-1',
          index: 0,
          placement: state.modules[0].attachments[0],
        },
        {
          type: 'rotateAttachment',
          moduleId: 'mod-1',
          index: 0,
          previousRotation: 0,
          newRotation: 270,
        },
        {
          type: 'swapVariant',
          moduleId: 'mod-1',
          index: 0,
          previousVariantId: undefined,
          newVariantId: 'large',
        },
        {
          type: 'moveAttachment',
          moduleId: 'mod-1',
          index: 0,
          previousCell: { row: 0, col: 0 },
          newCell: { row: 1, col: 1 },
        },
        { type: 'addModule', module: makeModule('mod-99') },
        { type: 'removeModule', module: state.modules[1], index: 1 },
        {
          type: 'placeSlot',
          slot: { kind: 'single', moduleId: 'mod-1', angleDeg: 270 },
        },
        { type: 'removeSlot', index: 0, slot: state.belt.slots[0] },
        { type: 'changeSlotAngle', index: 0, previousAngle: 0, newAngle: 120 },
        {
          type: 'createGroup',
          slotIndices: [0, 1],
          group: {
            kind: 'group',
            label: 'G',
            candidateModuleIds: ['mod-1', 'mod-2'],
            angleDeg: 0,
          },
          originalSlots: state.belt.slots as SingleSlot[],
        },
      ];

      for (const action of standardActions) {
        assertRoundTrip(state, action);
      }

      // dissolveGroup needs a state with a group slot
      const groupState: EditorState = {
        modules: state.modules,
        belt: {
          ...state.belt,
          slots: [
            {
              kind: 'group',
              label: 'G',
              candidateModuleIds: ['mod-1', 'mod-2'],
              angleDeg: 0,
            },
          ],
        },
      };
      assertRoundTrip(groupState, {
        type: 'dissolveGroup',
        index: 0,
        group: groupState.belt.slots[0] as GroupSlot,
        replacements: [
          { kind: 'single', moduleId: 'mod-1', angleDeg: 0 },
          { kind: 'single', moduleId: 'mod-2', angleDeg: 90 },
        ],
        originalIndices: [0, 1],
      });
    });
  });
});
