// Runde 61: Titelbilder der nächsten Momente vorladen, damit sie beim Wischen schon im Cache liegen.
// Jede Adresse wird je Sitzung nur einmal angefordert, höchstens MAX_PRELOAD laufen gleichzeitig, der Rest wartet in einer Schlange.

export const MAX_PRELOAD = 2;

/** Das Wenige, was vom Bild-Element gebraucht wird (einschleusbar, damit die Logik ohne DOM testbar ist) */
export interface ImgLike {
  referrerPolicy: string;
  decoding: string;
  onload: ((ev: Event) => unknown) | null;
  onerror: ((ev: Event | string) => unknown) | null;
  src: string;
}

export type PreloadDone = (ok: boolean, ms: number) => void;

export interface PreloaderDeps {
  make: () => ImgLike;
  now: () => number;
  max?: number;
}

export function createPreloader(deps: PreloaderDeps) {
  const max = deps.max ?? MAX_PRELOAD;
  const seen = new Set<string>();
  const queue: { url: string; done?: PreloadDone }[] = [];
  // Laufende Bilder werden gehalten, damit sie nicht vorzeitig verworfen werden
  const running = new Set<ImgLike>();

  const pump = () => {
    while (running.size < max && queue.length) {
      const job = queue.shift()!;
      const img = deps.make();
      // Gleiche Einstellungen wie das sichtbare img, damit der Cache-Eintrag passt
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      const t0 = deps.now();
      let over = false;
      const end = (ok: boolean) => {
        if (over) return;
        over = true;
        img.onload = null;
        img.onerror = null;
        running.delete(img);
        job.done?.(ok, deps.now() - t0);
        pump();
      };
      img.onload = () => end(true);
      img.onerror = () => end(false);
      running.add(img);
      img.src = job.url;
    }
  };

  return {
    request(url: string, done?: PreloadDone): void {
      if (!url || seen.has(url)) return;
      seen.add(url);
      queue.push({ url, done });
      pump();
    },
    /** Zahl der laufenden Vorladungen (für Tests) */
    active: () => running.size,
    waiting: () => queue.length,
  };
}

const shared = createPreloader({ make: () => new Image(), now: () => performance.now() });

export function preloadCover(url: string, onDone?: PreloadDone): void {
  shared.request(url, onDone);
}
