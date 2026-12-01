import { confirm } from '@/lib/confirm.web';

const options = { title: '회원 탈퇴할까요?', message: '되돌릴 수 없어요.', confirmLabel: '탈퇴', destructive: true };

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

function withWindowConfirm(answer: boolean) {
  const spy = jest.fn(() => answer);
  (globalThis as unknown as { window: unknown }).window = { confirm: spy };
  return spy;
}

test('resolves true when the user accepts, showing the title and message', async () => {
  const spy = withWindowConfirm(true);
  await expect(confirm(options)).resolves.toBe(true);
  expect(spy).toHaveBeenCalledWith('회원 탈퇴할까요?\n\n되돌릴 수 없어요.');
});

test('resolves false when the user cancels', async () => {
  withWindowConfirm(false);
  await expect(confirm(options)).resolves.toBe(false);
});

test('shows only the title when there is no message', async () => {
  const spy = withWindowConfirm(true);
  await confirm({ title: '이 지출을 삭제할까요?', confirmLabel: '삭제' });
  expect(spy).toHaveBeenCalledWith('이 지출을 삭제할까요?');
});
