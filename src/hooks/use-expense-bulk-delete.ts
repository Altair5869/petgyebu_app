import { useCallback, useState } from 'react';

import type { ApiClient } from '@/api/client';
import { useExpenseSelection } from '@/hooks/use-expense-selection';
import { confirm } from '@/lib/confirm';
import { DELETE_UNCONFIRMED, errorMessage } from '@/lib/error-message';

// Selection plus the confirm -> delete -> reload flow, shared by the screens that list expenses.
export function useExpenseBulkDelete(api: Pick<ApiClient, 'deleteExpenses'>) {
  const selection = useExpenseSelection();
  const { cancel: cancelSelection, start: startSelection, selected } = selection;
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const start = useCallback(() => {
    setMessage(null);
    startSelection();
  }, [startSelection]);
  const cancel = useCallback(() => {
    setMessage(null);
    cancelSelection();
  }, [cancelSelection]);

  const deleteSelected = async (reloadAll: () => void) => {
    if (deleting || selected.size === 0) return;
    const count = selected.size;
    const ok = await confirm({
      title: `${count}건을 삭제할까요?`,
      message: '삭제하면 되돌릴 수 없어요.',
      confirmLabel: '삭제',
      destructive: true,
    });
    if (!ok) return;
    setDeleting(true);
    setMessage(null);
    try {
      const { deletedCount } = await api.deleteExpenses([...selected]);
      cancelSelection();
      reloadAll();
      setMessage(`${deletedCount}건을 삭제했어요`);
    } catch (e) {
      setMessage(errorMessage(e, DELETE_UNCONFIRMED));
    } finally {
      setDeleting(false);
    }
  };

  return { ...selection, start, cancel, deleting, message, deleteSelected };
}
