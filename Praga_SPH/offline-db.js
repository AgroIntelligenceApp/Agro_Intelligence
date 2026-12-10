/* IndexedDB compartilhado do Agro Intelligence: talhões em cache e fila de sincronização. */
(function () {
  const DB_NAME = 'agro-intelligence-pragas';
  const DB_VERSION = 1;
  let opening;

  function open() {
    if (opening) return opening;
    opening = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('Este navegador não oferece armazenamento offline.'));
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('pending')) db.createObjectStore('pending', { keyPath: 'id_offline' });
        if (!db.objectStoreNames.contains('talhoes')) db.createObjectStore('talhoes', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Não foi possível abrir o armazenamento local.'));
      request.onblocked = () => reject(new Error('Feche outras abas do Agro Intelligence e tente novamente.'));
    });
    return opening;
  }

  async function request(store, operation, value) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, operation === 'get' || operation === 'getAll' ? 'readonly' : 'readwrite');
      const objectStore = tx.objectStore(store);
      let req;
      if (operation === 'get') req = objectStore.get(value);
      else if (operation === 'getAll') req = objectStore.getAll();
      else if (operation === 'delete') req = objectStore.delete(value);
      else req = objectStore.put(value);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Erro no armazenamento offline.'));
      tx.onabort = () => reject(tx.error || new Error('Transação local cancelada.'));
    });
  }

  window.AgroOffline = {
    open,
    get: (store, key) => request(store, 'get', key),
    getAll: store => request(store, 'getAll'),
    put: (store, value) => request(store, 'put', value),
    remove: (store, key) => request(store, 'delete', key)
  };
})();
