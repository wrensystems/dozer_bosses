import { FEED_KEYS, officialSnapshot, readStored } from "./syncModel.js";

export const OFFICIAL_DB = "iap-map-public-feeds-v1";

export function precedes(candidate, current) {
  return Boolean(
    current &&
      (Date.parse(candidate.retrieved_at) < Date.parse(current.retrieved_at) ||
        (candidate.source_updated_at &&
          current.source_updated_at &&
          Date.parse(candidate.source_updated_at) <
            Date.parse(current.source_updated_at))),
  );
}

function activeIds(snapshot, time) {
  return snapshot.features
    .filter(
      ({ properties }) =>
        (!properties.expires_at || Date.parse(properties.expires_at) > time) &&
        (!properties.area_role ||
          !properties.observed_at ||
          Date.parse(properties.observed_at) <= time),
    )
    .map((f) => f.id)
    .sort();
}

export function conflictsAtSameRetrieval(candidate, current, time) {
  if (!current || candidate.retrieved_at !== current.retrieved_at) return false;
  const a = activeIds(candidate, time),
    b = activeIds(current, time);
  return a.length !== b.length || a.some((id, i) => id !== b[i]);
}

export function mergeSuccessful(key, previous, snapshot, now) {
  const incoming = officialSnapshot(key, snapshot, now, "save");
  if (!["fresh", "cached"].includes(incoming.state))
    throw Error("Latest official refresh failed");
  if (previous) {
    try {
      const current = readStored(key, previous, now);
      if (
        precedes(incoming, current) ||
        conflictsAtSameRetrieval(incoming, current, now) ||
        now < Date.parse(previous.lastSuccessfulAt)
      )
        return previous;
      // An equal upstream revision can establish a new sync time but cannot
      // replace geometry or report attributes with a conflicting copy.
      if (incoming.retrieved_at === current.retrieved_at) {
        const present = new Set(incoming.features.map(f => f.id));
        const retained = previous.snapshot.features.filter(f => present.has(f.id));
        return {
          ...previous,
          snapshot: {...previous.snapshot, features:retained, count:retained.length},
          lastSuccessfulAt:new Date(now).toISOString(),
        };
      }
    } catch {
      /* A newly validated snapshot repairs an unreadable local record. */
    }
  }
  return {
    version: 1,
    key,
    snapshot: incoming,
    lastSuccessfulAt: new Date(now).toISOString(),
  };
}

// The key and record projection are checked again at the persistence boundary.
// Both stores are in one database so an older tab cannot undo a newer successful check.
function transact(key, writable, work) {
  if (!FEED_KEYS.includes(key))
    return Promise.reject(Error("Unknown public source"));
  return new Promise((resolve, reject) => {
    let db,
      tx,
      done = false,
      result;
    const finish = (error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      db?.close();
      if (error) reject(error);
      else resolve(result);
    };
    const timer = setTimeout(() => {
      try {
        tx?.abort();
      } catch {
        /* Already finished. */
      }
      finish(Error("Report storage timed out"));
    }, 3500);
    let request;
    try {
      request = globalThis.indexedDB.open(OFFICIAL_DB, 1);
    } catch (error) {
      finish(error);
      return;
    }
    request.onupgradeneeded = () => {
      request.result.createObjectStore("feeds", { keyPath: "key" });
      request.result.createObjectStore("attempts", { keyPath: "key" });
    };
    request.onerror = () => finish(request.error);
    request.onsuccess = () => {
      db = request.result;
      if (done) {
        db.close();
        return;
      }
      tx = db.transaction(
        ["feeds", "attempts"],
        writable ? "readwrite" : "readonly",
      );
      tx.onerror = tx.onabort = () =>
        finish(tx.error || Error("Report storage interrupted"));
      tx.oncomplete = () => finish();
      const feeds = tx.objectStore("feeds"),
        attempts = tx.objectStore("attempts");
      const getFeed = feeds.get(key),
        getAttempt = attempts.get(key);
      // Both reads are queued in this order in the same transaction.
      getAttempt.onsuccess = () => {
        try {
          result = work(feeds, attempts, getFeed.result, getAttempt.result);
        } catch (error) {
          tx.abort();
          finish(error);
        }
      };
    };
  });
}

export const officialStorage = {
  read(key) {
    return transact(key, false, (_feeds, _attempts, record, attempt) =>
      record || attempt
        ? { ...record, failedAt: attempt?.failedAt || null }
        : null,
    );
  },
  write(key, snapshot, now) {
    return transact(key, true, (feeds, attempts, old, attempt) => {
      const next = mergeSuccessful(key, old, snapshot, now);
      if (next !== old) feeds.put(next);
      if (
        attempt &&
        Date.parse(attempt.failedAt) <= Date.parse(next.lastSuccessfulAt)
      )
        attempts.delete(key);
      return next;
    });
  },
  failure(key, time) {
    return transact(key, true, (_feeds, attempts, record, previous) => {
      if (
        time >= (Date.parse(record?.lastSuccessfulAt) || 0) &&
        time >= (Date.parse(previous?.failedAt) || 0)
      )
        attempts.put({ key, failedAt: new Date(time).toISOString() });
    });
  },
};
