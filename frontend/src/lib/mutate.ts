import { showToast } from './toast';

export async function mutate(url: string, init: RequestInit): Promise<boolean> {
  try {
    const res = await fetch(url, init);
    if (res.ok) return true;
    const error = await res.json().catch(() => ({}));
    showToast(error.error || 'Could not save changes. Please try again.', 'error');
  } catch {
    showToast('Connection lost. Please try again.', 'error');
  }
  return false;
}
