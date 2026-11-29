import { useEffect, useState } from 'react';
import type { ToastVariant } from './toast';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant?: ToastVariant;
  duration?: number;
}

type Listener = (items: ToastMessage[]) => void;

const MAX_TOASTS = 4;
let toasts: ToastMessage[] = [];
const listeners = new Set<Listener>();
let counter = 0;

function emit() {
  for (const listener of listeners) {
    listener(toasts);
  }
}

export function dismissToast(id: string) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export function toast(input: Omit<ToastMessage, 'id'>): string {
  const id = `toast-${++counter}`;
  toasts = [{ id, duration: 4000, ...input }, ...toasts].slice(0, MAX_TOASTS);
  emit();
  return id;
}

export function useToast() {
  const [items, setItems] = useState<ToastMessage[]>(toasts);

  useEffect(() => {
    listeners.add(setItems);
    return () => {
      listeners.delete(setItems);
    };
  }, []);

  return {
    toasts: items,
    toast,
    dismiss: dismissToast,
  };
}
