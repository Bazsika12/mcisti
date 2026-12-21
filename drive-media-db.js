
const DB_NAME = "mc_isti_drive_media_v1";
const STORES = ["music", "clips", "avatar"];

function openIdb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined" || !indexedDB) {
      reject(new Error("Az IndexedDB nem elérhető."));
      return;
    }
    let req;
    try {
      req = indexedDB.open(DB_NAME, 1);
    } catch (e) {
      reject(e);
      return;
    }
    const timer = setTimeout(() => reject(new Error("Az IndexedDB megnyitása időtúllépés.")), 4000);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: "id", autoIncrement: true });
        }
      }
    };
    req.onsuccess = () => {
      clearTimeout(timer);
      resolve(req.result);
    };
    req.onerror = () => {
      clearTimeout(timer);
      reject(req.error || new Error("Az IndexedDB hibát jelzett."));
    };
    req.onblocked = () => {
      clearTimeout(timer);
      reject(new Error("Az IndexedDB meg van blokkolva."));
    };
  });
}

function idbBackend(db) {
  function run(store, mode, fn) {
    return new Promise((resolve, reject) => {
      let tx;
      try {
        tx = db.transaction(store, mode);
      } catch (e) {
        reject(e);
        return;
      }
      let result;
      let req;
      try {
        req = fn(tx.objectStore(store));
      } catch (e) {
        reject(e);
        return;
      }
      req.onsuccess = () => {
        result = req.result;
      };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error || req.error);
      tx.onabort = () => reject(tx.error || new Error("A tranzakció megszakadt."));
    });
  }
  return {
    mode: "indexeddb",
    getAll: (store) => run(store, "readonly", (os) => os.getAll()),
    get: (store, id) => run(store, "readonly", (os) => os.get(id)),
    put: (store, record) => run(store, "readwrite", (os) => os.put(record)),
    remove: (store, id) => run(store, "readwrite", (os) => os.delete(id)),
    clear: (store) => run(store, "readwrite", (os) => os.clear())
  };
}

function memoryBackend() {
  const data = {};
  for (const name of STORES) data[name] = new Map();
  let nextId = 1;
  return {
    mode: "memory",
    getAll: async (store) => Array.from(data[store].values()).map((r) => Object.assign({}, r)),
    get: async (store, id) => {
      const r = data[store].get(id);
      return r ? Object.assign({}, r) : undefined;
    },
    put: async (store, record) => {
      const rec = Object.assign({}, record);
      if (rec.id === undefined || rec.id === null) {
        rec.id = nextId;
        nextId += 1;
      }
      data[store].set(rec.id, rec);
      return rec.id;
    },
    remove: async (store, id) => {
      data[store].delete(id);
    },
    clear: async (store) => {
      data[store].clear();
    }
  };
}

export async function fetchBundled(path) {
  try {
    const res = await fetch(path);
    if (!res.ok) return null;
    return await res.blob();
  } catch (e) {
    return null;
  }
}

export async function openMediaDb() {
  try {
    const db = await openIdb();
    db.onversionchange = () => {
      try {
        db.close();
      } catch (e) {
      }
    };
    return idbBackend(db);
  } catch (e) {
    return memoryBackend();
  }
}
