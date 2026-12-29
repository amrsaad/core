// Runde 111: Wahl der Hauptansicht. "classic" (Standard) ist der bisherige Feed, "today" der Prototyp Tagesblatt.
// Die Wahl ist nur lokal (localStorage), nie Teil des synchronisierten Standes. ?layout=today oder ?layout=classic setzt sie.
import { useSyncExternalStore } from 'react';
import { lsKey } from '../lib/ns';

export type Layout = 'classic' | 'today';

export const LAYOUT_KEY = lsKey('layout');

const parse = (v: string | null | undefined): Layout | null => (v === 'today' || v === 'classic' ? v : null);

/** Parameter der Adresse vor gespeicherter Wahl, ohne beides "classic" */
export const layoutFrom = (search: string, stored: string | null): Layout => parse(new URLSearchParams(search).get('layout')) ?? parse(stored) ?? 'classic';

const store = (l: Layout) => {
  try {
    localStorage.setItem(LAYOUT_KEY, l);
  } catch {
    /* Speicher gesperrt: die Wahl gilt nur für diese Sitzung */
  }
};

const read = (): Layout => {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(LAYOUT_KEY);
  } catch {
    /* gesperrt */
  }
  const search = typeof location === 'undefined' ? '' : location.search;
  const l = layoutFrom(search, stored);
  if (parse(new URLSearchParams(search).get('layout'))) store(l);
  return l;
};

let current: Layout | null = null;
const subs = new Set<() => void>();

export const getLayout = (): Layout => (current ??= read());

export function setLayout(l: Layout): void {
  current = l;
  store(l);
  for (const f of [...subs]) f();
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

export const useLayout = (): Layout => useSyncExternalStore(subscribe, getLayout);
