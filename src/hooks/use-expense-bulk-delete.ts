import { useCallback, useRef, useState } from 'react';

import { RequestTimeoutError, type ApiClient } from '@/api/client';
import { useExpenseSelection } from '@/hooks/use-expense-selection';
import { confirm } from '@/lib/confirm';
import { ALREADY_DELETED, DELETE_UNCONFIRMED_RELOADED, errorMessage } from '@/lib/error-message';

// Selection plus the confirm -> delete -> reload flow, shared by the screens that list expenses.
export function useExpenseBulkDelete(api: Pick<ApiClient, 'deleteExpenses'>) {
  const selection = useExpenseSelection();
  const { cancel: cancelSelection, start: startSelection, selected } = selection;
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Bumped whenever the selection is cancelled, so a delete answered after that is ignored.
  const generation = useRef(0);
  const confirming = useRef(false);

  const start = useCallback(() => {
    setMessage(null);
    startSelection();
  }, [startSelection]);
  const cancel = useCallback(() => {
    generation.current += 1;
    setMessage(null);
    cancelSelection();
  }, [cancelSelection]);

  const deleteSelected = async (reloadAll: () => void) => {
    if (deleting || confirming.current || selected.size === 0) return;
    const count = selected.size;
    const started = generation.current;
    // A second tap while the dialog is open must not open another one.
    confirming.current = true;
    let ok: boolean;
    try {
      ok = await confirm({
        title: `${count}건을 삭제할까요?`,
        message: '삭제하면 되돌릴 수 없어요.',
        confirmLabel: '삭제',
        destructive: true,
      });
    } finally {
      confirming.current = false;
    }
    if (!ok || generation.current !== started) return;
    setDeleting(true);
    setMessage(null);
    try {
      const { deletedCount } = await api.deleteExpenses([...selected]);
      // The server already deleted: reload even if the selection was cancelled meanwhile.
      reloadAll();
      if (generation.current !== started) return;
      cancelSelection();
      setMessage(deletedCount === 0 ? ALREADY_DELETED : `${deletedCount}건을 삭제했어요`);
    } catch (e) {
      // A timeout may still have deleted rows, so show the server's state; the selection stays,
      // and the screen drops the ids that are gone (see `retain`).
      const unconfirmed = e instanceof RequestTimeoutError;
      if (unconfirmed) reloadAll();
      if (generation.current !== started) return;
      setMessage(unconfirmed ? DELETE_UNCONFIRMED_RELOADED : errorMessage(e));
    } finally {
      setDeleting(false);
    }
  };

  return { ...selection, start, cancel, deleting, message, deleteSelected };
}
