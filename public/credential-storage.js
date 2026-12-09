(() => {
  "use strict";

  const databaseName = "yiban-api-credentials";
  const storeName = "credentials";
  const idleLimit = 30 * 24 * 60 * 60 * 1000;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      let blocked = false;
      request.onupgradeneeded = () => request.result.createObjectStore(storeName);
      request.onerror = () => reject(request.error);
      request.onblocked = () => {
        blocked = true;
        reject(new Error("浏览器的密钥存储暂时无法打开。"));
      };
      request.onsuccess = () => {
        const database = request.result;
        if (blocked) {
          database.close();
          return;
        }
        database.onversionchange = () => database.close();
        resolve(database);
      };
    });
  }

  async function update(account, visit) {
    const database = await openDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = database.transaction(storeName, "readwrite");
        const store = transaction.objectStore(storeName);
        const request = store.get(account);
        let result;
        transaction.oncomplete = () => resolve(result);
        transaction.onabort = () => reject(transaction.error ?? new Error("浏览器无法保存密钥。"));
        request.onsuccess = () => {
          try {
            result = visit(request.result, store);
          } catch (error) {
            transaction.abort();
            reject(error);
          }
        };
      });
    } finally {
      database.close();
    }
  }

  function isExpired(record, now) {
    return !Number.isSafeInteger(record.expiresAt) || record.expiresAt <= now;
  }

  function cipherParameters(account, { scope, id, iv }) {
    return { name: "AES-GCM", iv, additionalData: encoder.encode(JSON.stringify([account, scope, id])) };
  }

  async function load(account, scope) {
    const record = await update(account, (entry, store) => {
      if (!entry) return null;
      if (isExpired(entry, Date.now())) {
        store.delete(account);
        return null;
      }
      return entry.scope === scope ? entry : null;
    });
    if (!record) return null;

    try {
      const secret = await crypto.subtle.decrypt(cipherParameters(account, record), record.key, record.ciphertext);
      return { id: record.id, apiKey: decoder.decode(secret), expiresAt: record.expiresAt };
    } catch {
      await update(account, (entry, store) => {
        if (entry?.scope === scope && entry.id === record.id) store.delete(account);
      });
      return null;
    }
  }

  async function save(account, scope, apiKey) {
    const id = crypto.randomUUID();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const ciphertext = await crypto.subtle.encrypt(cipherParameters(account, { scope, id, iv }), key, encoder.encode(apiKey));
    const expiresAt = Date.now() + idleLimit;
    await update(account, (_entry, store) => store.put({ scope, id, iv, key, ciphertext, expiresAt }, account));
    return { id, apiKey, expiresAt };
  }

  async function refresh(account, scope, id) {
    return update(account, (record, store) => {
      if (record?.scope !== scope || record.id !== id) return null;
      const now = Date.now();
      if (isExpired(record, now)) {
        store.delete(account);
        return null;
      }
      const expiresAt = now + idleLimit;
      store.put({ ...record, expiresAt }, account);
      return expiresAt;
    });
  }

  globalThis.yibanCredentialStorage = {
    forAccount(account) {
      return {
        load: (scope) => load(account, scope),
        save: (scope, key) => save(account, scope, key),
        refresh: (scope, id) => refresh(account, scope, id),
        clear: () => update(account, (_record, store) => store.delete(account))
      };
    }
  };
})();
