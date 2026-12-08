import { useCallback, useState } from 'react';

export const MAX_BATCH_DELETE = 100;
export const LIMIT_MESSAGE = '한 번에 100건까지 삭제할 수 있어요';

type State = { active: boolean; selected: ReadonlySet<number>; limitHit: boolean };

const IDLE: State = { active: false, selected: new Set(), limitHit: false };

export function useExpenseSelection() {
  const [state, setState] = useState<State>(IDLE);

  const start = useCallback(() => setState({ active: true, selected: new Set(), limitHit: false }), []);
  const cancel = useCallback(() => setState(IDLE), []);

  const toggle = useCallback((id: number) => {
    setState((prev) => {
      if (prev.selected.has(id)) {
        const next = new Set(prev.selected);
        next.delete(id);
        return { ...prev, selected: next, limitHit: false };
      }
      if (prev.selected.size >= MAX_BATCH_DELETE) return { ...prev, limitHit: true };
      return { ...prev, selected: new Set(prev.selected).add(id), limitHit: false };
    });
  }, []);

  const selectAll = useCallback((ids: number[]) => {
    setState((prev) => ({
      ...prev,
      selected: new Set(ids.slice(0, MAX_BATCH_DELETE)),
      limitHit: ids.length > MAX_BATCH_DELETE,
    }));
  }, []);

  // Drops selected ids that are no longer in the visible list (e.g. deleted by an unconfirmed request).
  const retain = useCallback((ids: number[]) => {
    setState((prev) => {
      if (!prev.active) return prev;
      const visible = new Set(ids);
      const kept = [...prev.selected].filter((id) => visible.has(id));
      return kept.length === prev.selected.size ? prev : { ...prev, selected: new Set(kept) };
    });
  }, []);

  const clearAll = useCallback(() => setState((prev) => ({ ...prev, selected: new Set(), limitHit: false })), []);

  return { ...state, start, cancel, toggle, selectAll, clearAll, retain };
}
