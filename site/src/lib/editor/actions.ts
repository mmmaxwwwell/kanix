import type {
  AttachmentPlacement,
  Belt,
  Module,
  Slot,
  SingleSlot,
  GroupSlot,
} from './types';

/**
 * Editor state that actions operate on.
 * Contains the user's module library and the active belt.
 */
export interface EditorState {
  modules: Module[];
  belt: Belt;
}

// -- Action variant interfaces --

export interface PlaceAttachmentAction {
  type: 'placeAttachment';
  moduleId: string;
  placement: AttachmentPlacement;
  /** If set, insert at this index instead of appending. Used by invert. */
  atIndex?: number;
}

export interface RemoveAttachmentAction {
  type: 'removeAttachment';
  moduleId: string;
  /** Index within the module's attachments array. */
  index: number;
  /** Snapshot of the removed placement (needed for invert). */
  placement: AttachmentPlacement;
}

export interface RotateAttachmentAction {
  type: 'rotateAttachment';
  moduleId: string;
  index: number;
  previousRotation: 0 | 90 | 180 | 270;
  newRotation: 0 | 90 | 180 | 270;
}

export interface SwapVariantAction {
  type: 'swapVariant';
  moduleId: string;
  index: number;
  previousVariantId: string | undefined;
  newVariantId: string | undefined;
}

export interface MoveAttachmentAction {
  type: 'moveAttachment';
  moduleId: string;
  index: number;
  previousCell: { row: number; col: number };
  newCell: { row: number; col: number };
}

export interface AddModuleAction {
  type: 'addModule';
  module: Module;
  /** If set, insert at this index instead of appending. Used by invert. */
  atIndex?: number;
}

export interface RemoveModuleAction {
  type: 'removeModule';
  module: Module;
  /** Index at which the module was removed (needed for invert). */
  index: number;
}

export interface PlaceSlotAction {
  type: 'placeSlot';
  slot: Slot;
  /** If set, insert at this index instead of appending. Used by invert. */
  atIndex?: number;
}

export interface RemoveSlotAction {
  type: 'removeSlot';
  index: number;
  slot: Slot;
}

export interface ChangeSlotAngleAction {
  type: 'changeSlotAngle';
  index: number;
  previousAngle: number;
  newAngle: number;
}

export interface CreateGroupAction {
  type: 'createGroup';
  /** Indices of the SingleSlots being merged into a group (sorted ascending). */
  slotIndices: number[];
  /** The resulting group slot. */
  group: GroupSlot;
  /** Snapshots of the original single slots (for invert). */
  originalSlots: SingleSlot[];
}

export interface DissolveGroupAction {
  type: 'dissolveGroup';
  /** Index of the group slot being dissolved. */
  index: number;
  /** The group being dissolved (for invert). */
  group: GroupSlot;
  /** The single slots that replace it. */
  replacements: SingleSlot[];
  /** Original indices where the single slots were before grouping (for invert). */
  originalIndices?: number[];
}

/** Discriminated union of all undoable editor actions per FR-802. */
export type Action =
  | PlaceAttachmentAction
  | RemoveAttachmentAction
  | RotateAttachmentAction
  | SwapVariantAction
  | MoveAttachmentAction
  | AddModuleAction
  | RemoveModuleAction
  | PlaceSlotAction
  | RemoveSlotAction
  | ChangeSlotAngleAction
  | CreateGroupAction
  | DissolveGroupAction;

/**
 * Apply an action to editor state, returning a new state (immutable).
 */
export function apply(state: EditorState, action: Action): EditorState {
  switch (action.type) {
    case 'placeAttachment': {
      return {
        ...state,
        modules: state.modules.map((m) => {
          if (m.id !== action.moduleId) return m;
          const atts = [...m.attachments];
          if (action.atIndex !== undefined) {
            atts.splice(action.atIndex, 0, action.placement);
          } else {
            atts.push(action.placement);
          }
          return { ...m, attachments: atts };
        }),
      };
    }
    case 'removeAttachment': {
      return {
        ...state,
        modules: state.modules.map((m) => {
          if (m.id !== action.moduleId) return m;
          const idx =
            action.index === -1 ? m.attachments.length - 1 : action.index;
          return {
            ...m,
            attachments: m.attachments.filter((_, i) => i !== idx),
          };
        }),
      };
    }
    case 'rotateAttachment': {
      return {
        ...state,
        modules: state.modules.map((m) =>
          m.id === action.moduleId
            ? {
                ...m,
                attachments: m.attachments.map((a, i) =>
                  i === action.index
                    ? { ...a, rotation: action.newRotation }
                    : a
                ),
              }
            : m
        ),
      };
    }
    case 'swapVariant': {
      return {
        ...state,
        modules: state.modules.map((m) =>
          m.id === action.moduleId
            ? {
                ...m,
                attachments: m.attachments.map((a, i) =>
                  i === action.index
                    ? { ...a, variantId: action.newVariantId }
                    : a
                ),
              }
            : m
        ),
      };
    }
    case 'moveAttachment': {
      return {
        ...state,
        modules: state.modules.map((m) =>
          m.id === action.moduleId
            ? {
                ...m,
                attachments: m.attachments.map((a, i) =>
                  i === action.index
                    ? { ...a, originCell: action.newCell }
                    : a
                ),
              }
            : m
        ),
      };
    }
    case 'addModule': {
      const mods = [...state.modules];
      if (action.atIndex !== undefined) {
        mods.splice(action.atIndex, 0, action.module);
      } else {
        mods.push(action.module);
      }
      return { ...state, modules: mods };
    }
    case 'removeModule': {
      if (action.index === -1) {
        // Remove last module matching the id
        const lastIdx = state.modules.map((m) => m.id).lastIndexOf(action.module.id);
        return {
          ...state,
          modules: state.modules.filter((_, i) => i !== lastIdx),
        };
      }
      return {
        ...state,
        modules: state.modules.filter((_, i) => i !== action.index),
      };
    }
    case 'placeSlot': {
      const slots = [...state.belt.slots];
      if (action.atIndex !== undefined) {
        slots.splice(action.atIndex, 0, action.slot);
      } else {
        slots.push(action.slot);
      }
      return { ...state, belt: { ...state.belt, slots } };
    }
    case 'removeSlot': {
      const idx =
        action.index === -1
          ? state.belt.slots.length - 1
          : action.index;
      return {
        ...state,
        belt: {
          ...state.belt,
          slots: state.belt.slots.filter((_, i) => i !== idx),
        },
      };
    }
    case 'changeSlotAngle': {
      return {
        ...state,
        belt: {
          ...state.belt,
          slots: state.belt.slots.map((s, i) =>
            i === action.index ? { ...s, angleDeg: action.newAngle } : s
          ),
        },
      };
    }
    case 'createGroup': {
      // Remove old single slots (in reverse order to preserve indices)
      const sortedDesc = [...action.slotIndices].sort((a, b) => b - a);
      const newSlots = [...state.belt.slots];
      for (const idx of sortedDesc) {
        newSlots.splice(idx, 1);
      }
      // Insert group at the position of the first removed slot
      const insertAt = Math.min(...action.slotIndices);
      newSlots.splice(insertAt, 0, action.group);
      return { ...state, belt: { ...state.belt, slots: newSlots } };
    }
    case 'dissolveGroup': {
      const slots = [...state.belt.slots];
      slots.splice(action.index, 1);
      if (action.originalIndices) {
        // Re-insert replacements at their original indices (ascending order
        // preserves index stability when slots were non-contiguous).
        const pairs = action.replacements.map((slot, i) => ({
          idx: action.originalIndices![i],
          slot,
        }));
        pairs.sort((a, b) => a.idx - b.idx);
        for (const { idx, slot } of pairs) {
          slots.splice(idx, 0, slot);
        }
      } else {
        slots.splice(action.index, 0, ...action.replacements);
      }
      return { ...state, belt: { ...state.belt, slots } };
    }
  }
}

/**
 * Compute the inverse of an action: applying `invert(action)` after
 * `apply(action)` restores the original state.
 */
export function invert(action: Action): Action {
  switch (action.type) {
    case 'placeAttachment':
      // index = -1 means "last element" — used when atIndex wasn't specified (append)
      return {
        type: 'removeAttachment',
        moduleId: action.moduleId,
        index: action.atIndex ?? -1,
        placement: action.placement,
      };
    case 'removeAttachment':
      return {
        type: 'placeAttachment',
        moduleId: action.moduleId,
        placement: action.placement,
        atIndex: action.index,
      };
    case 'rotateAttachment':
      return {
        type: 'rotateAttachment',
        moduleId: action.moduleId,
        index: action.index,
        previousRotation: action.newRotation,
        newRotation: action.previousRotation,
      };
    case 'swapVariant':
      return {
        type: 'swapVariant',
        moduleId: action.moduleId,
        index: action.index,
        previousVariantId: action.newVariantId,
        newVariantId: action.previousVariantId,
      };
    case 'moveAttachment':
      return {
        type: 'moveAttachment',
        moduleId: action.moduleId,
        index: action.index,
        previousCell: action.newCell,
        newCell: action.previousCell,
      };
    case 'addModule':
      return {
        type: 'removeModule',
        module: action.module,
        index: action.atIndex ?? -1,
      };
    case 'removeModule':
      return {
        type: 'addModule',
        module: action.module,
        atIndex: action.index,
      };
    case 'placeSlot':
      return {
        type: 'removeSlot',
        index: action.atIndex ?? -1,
        slot: action.slot,
      };
    case 'removeSlot':
      return {
        type: 'placeSlot',
        slot: action.slot,
        atIndex: action.index,
      };
    case 'changeSlotAngle':
      return {
        type: 'changeSlotAngle',
        index: action.index,
        previousAngle: action.newAngle,
        newAngle: action.previousAngle,
      };
    case 'createGroup': {
      // Inverse: dissolve the group back into original slots.
      // The group was inserted at min(slotIndices).
      const groupIndex = Math.min(...action.slotIndices);
      return {
        type: 'dissolveGroup',
        index: groupIndex,
        group: action.group,
        replacements: action.originalSlots,
        originalIndices: action.slotIndices,
      };
    }
    case 'dissolveGroup':
      return {
        type: 'createGroup',
        slotIndices: action.originalIndices ?? [action.index],
        group: action.group,
        originalSlots: action.replacements,
      };
  }
}
