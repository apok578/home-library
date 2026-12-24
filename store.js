// The copy of the library kept on this device for offline viewing.
function open() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('home-library', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('copy');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function run(mode, work) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('copy', mode);
      const request = work(tx.objectStore('copy'));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export const save = (data) => run('readwrite', (s) => s.put(data, 'library'));
export const load = () => run('readonly', (s) => s.get('library'));
export const clear = () => run('readwrite', (s) => s.clear());
