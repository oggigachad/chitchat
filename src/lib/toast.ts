export type ToastType = 'success' | 'error' | 'info';

export interface ToastPayload {
  id: string;
  message: string;
  type: ToastType;
}

export function showToast(message: string, type: ToastType = 'info') {
  if (typeof window !== 'undefined') {
    const payload: ToastPayload = {
      id: Math.random().toString(36).substring(2, 9),
      message,
      type,
    };
    window.dispatchEvent(new CustomEvent('chitchat:toast', { detail: payload }));
  }
}

