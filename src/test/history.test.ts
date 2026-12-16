import { describe, expect, it } from 'vitest';
import {
  canRedo,
  canUndo,
  createHistoryState,
  pushHistory,
  redoHistory,
  undoHistory,
} from '../lib/history';

describe('history undo/redo helpers', () => {
  it('supports push, undo and redo transitions', () => {
    let state = createHistoryState('v1');
    expect(canUndo(state)).toBe(false);
    expect(canRedo(state)).toBe(false);

    state = pushHistory(state, 'v2');
    state = pushHistory(state, 'v3');
    expect(state.present).toBe('v3');
    expect(canUndo(state)).toBe(true);

    state = undoHistory(state);
    expect(state.present).toBe('v2');
    expect(canRedo(state)).toBe(true);

    state = redoHistory(state);
    expect(state.present).toBe('v3');
    expect(canRedo(state)).toBe(false);
  });

  it('clears redo stack on new edit and caps max steps', () => {
    let state = createHistoryState(0);
    state = pushHistory(state, 1, 3);
    state = pushHistory(state, 2, 3);
    state = undoHistory(state);
    expect(state.future).toEqual([2]);

    state = pushHistory(state, 99, 3);
    expect(state.future).toEqual([]);

    for (let i = 100; i < 110; i += 1) {
      state = pushHistory(state, i, 3);
    }
    expect(state.past.length).toBe(3);
  });
});
