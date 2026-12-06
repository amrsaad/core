// Testzustand für die Abrufkarte (Runde 67): eine erste Karte kommt nie von heute, darum braucht ein Test Logeinträge vom Vortag.
// Schreibt momentLog in den gespeicherten Stand (IndexedDB core/kv/state), bevor die App startet. Keine Produktiv-Hintertür.
// Aufruf vor dem ersten goto der App: await seedLog(page, url, entries)  (entries: [{ id, day, ended, watched, read? }], patch: Teil des Standes, z. B. { settings: { form: 'text' } })
export async function seedLog(page, url, entries, patch = {}) {
  // Eine Datei derselben Origin laden (kein App-Code), dort die Datenbank so anlegen, wie die App sie erwartet (Version 1, Speicher kv)
  await page.goto(`${url}icon.svg`);
  await page.evaluate(
    ({ momentLog, patch }) =>
      new Promise((res, rej) => {
        const rq = indexedDB.open('core', 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
        rq.onerror = () => rej(rq.error);
        rq.onsuccess = () => {
          const tx = rq.result.transaction('kv', 'readwrite');
          const st = tx.objectStore('kv');
          const g = st.get('state');
          g.onsuccess = () => {
            const cur = g.result ?? { version: 1 };
            st.put({ ...cur, ...patch, momentLog, settings: { ...(cur.settings ?? {}), ...(patch.settings ?? {}) } }, 'state');
          };
          tx.oncomplete = () => { rq.result.close(); res(true); };
          tx.onerror = () => rej(tx.error);
        };
      }),
    { momentLog: entries, patch },
  );
}
