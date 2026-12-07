// The first-use photo notice is shown only in the mini app (photo-notice.web.ts); native has no photo button.
export async function hasSeenPhotoNotice(): Promise<boolean> {
  return true;
}

export async function markPhotoNoticeSeen(): Promise<void> {}
