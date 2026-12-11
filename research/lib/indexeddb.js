(function (root) {
  'use strict';
  const KEY = 'head';
  const transaction = (database, names, mode, durability) =>
    durability ? database.transaction(names, mode, { durability }) : database.transaction(names, mode);

  class IndexedStore {
    static async open(initial) {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open('srl-synthetic-v1', 1);
        request.onblocked = () => reject(new Error('IndexedDBの更新が別のタブでブロックされました'));
        request.onerror = () => reject(request.error);
        request.onupgradeneeded = () => {
          const db = request.result;
          db.createObjectStore('state').add({ current: initial, previous: null, blocked: false }, KEY);
          db.createObjectStore('drafts');
        };
        request.onsuccess = () => databaseReady(request.result);
        function databaseReady(db) {
          db.onversionchange = () => db.close();
          resolve(db);
        }
      });
      return new IndexedStore(database);
    }

    constructor(database) { this.database = database; }
    close() { this.database.close(); }

    run(name, mode, use) {
      return new Promise((resolve, reject) => {
        const tx = transaction(this.database, name, mode, mode === 'readwrite' ? 'strict' : undefined);
        let result;
        let failure;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(failure ?? tx.error ?? new Error('transaction aborted'));
        const setResult = value => { result = value; };
        const abort = error => { failure = error; tx.abort(); };
        use(tx.objectStore(name), setResult, abort);
      });
    }

    read() { return this.get('state', KEY); }
    readback() { return this.read(); }
    recover(id) { return this.get('drafts', id); }
    remember(id, value) {
      return this.run('drafts', 'readwrite', store => store.add(value, id));
    }
    get(name, key) {
      return this.run(name, 'readonly', (store, finish) => {
        const request = store.get(key);
        request.onsuccess = () => finish(request.result);
      });
    }
    change(edit) {
      return this.run('state', 'readwrite', (store, finish, abort) => {
        const request = store.get(KEY);
        request.onsuccess = () => {
          try {
            const { state, result } = edit(request.result);
            if (state) store.put(state, KEY);
            finish(result);
          } catch (error) {
            abort(error);
          }
        };
      });
    }
  }
  root.SRL.IndexedStore = IndexedStore;
})(globalThis);
