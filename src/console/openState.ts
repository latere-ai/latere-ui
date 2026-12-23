// Which parent rows of the console sidebar are open. The rule lives apart
// from the component so it is tested alone: a parent the viewer has opened or closed
// keeps that choice, one they have not touched is open exactly when it holds
// the current page, and arriving at a page opens every parent above it. The
// map persists per viewer in localStorage under a host-chosen key; storage
// that is missing, full or blocked leaves the rail working without memory.
// A rail that keeps one section open folds the others when a page is arrived
// at, and folds the last one opened by hand when another is.

import { hasChildren, type NavItem } from './nav';

/** The storage key used when the host names none. */
export const DEFAULT_NAV_OPEN_KEY = 'latere-ui:console-nav-open';

/** Parent id to open (true) or closed (false). Absent means untouched. */
export type NavOpenState = Record<string, boolean>;

// The window's storage. Reading the property itself throws in a sandboxed
// frame, and there is no window during server rendering.
function storage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/** The stored map for `key`, or an empty one when there is none to read. */
export function readNavOpen(key: string | null | undefined): NavOpenState {
  if (!key) return {};
  try {
    const raw = storage()?.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const state: NavOpenState = {};
    for (const [id, open] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof open === 'boolean') state[id] = open;
    }
    return state;
  } catch {
    // Blocked storage or a value another version wrote: start untouched.
    return {};
  }
}

/** Store the map under `key`. A failed write keeps the in-memory state. */
export function writeNavOpen(key: string | null | undefined, state: NavOpenState): void {
  if (!key) return;
  try {
    storage()?.setItem(key, JSON.stringify(state));
  } catch {
    // Private mode, quota or a sandboxed frame: the rail still works this visit.
  }
}

/** Whether the parent `id` shows its children. */
export function isNavOpen(state: NavOpenState, id: string, path: NavItem[]): boolean {
  const choice = state[id];
  if (choice !== undefined) return choice;
  return path.some((item) => item.id === id);
}

/**
 * The map with every parent on the active path opened. Returns `state`
 * itself when nothing changes, so a caller can skip a render and a write.
 */
export function openActivePath(state: NavOpenState, path: NavItem[]): NavOpenState {
  let next = state;
  for (const item of path) {
    if (!hasChildren(item) || state[item.id] === true) continue;
    if (next === state) next = { ...state };
    next[item.id] = true;
  }
  return next;
}

/** The map with the parent `id` set to `open`. */
export function setNavOpen(state: NavOpenState, id: string, open: boolean): NavOpenState {
  return state[id] === open ? state : { ...state, [id]: open };
}

/**
 * The map with the parents on the active path open and every other one
 * untouched, so folded. Returns `state` itself when it already says so.
 */
export function openOnlyPath(state: NavOpenState, path: NavItem[]): NavOpenState {
  const open = path.filter(hasChildren);
  if (Object.keys(state).length === open.length && open.every((item) => state[item.id] === true)) return state;
  return Object.fromEntries(open.map((item) => [item.id, true]));
}

/**
 * The map with the parent `id` open beside the active path's own parents,
 * which keep the choice made for them, and every other one untouched.
 */
export function openOnly(state: NavOpenState, id: string, path: NavItem[]): NavOpenState {
  const kept = Object.entries(state).filter(([key]) => path.some((item) => item.id === key));
  return { ...Object.fromEntries(kept), [id]: true };
}
