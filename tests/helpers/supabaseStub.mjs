/**
 * Stand-in for @supabase/supabase-js, loaded in place of the real thing by
 * helpers/loader.mjs.
 *
 * It records every storage call, which is what lets a test assert that a
 * rejected request never reached storage at all. "Returned a 400" and "did
 * not write the file" are different claims, and only the second one matters.
 */
export const calls = [];
export let uploadResult = { error: null };

export function setUploadResult(r) {
  uploadResult = r;
}

/** What a select on each table returns, e.g. tables.bookings = [row]. */
export const tables = {};

export function reset() {
  calls.length = 0;
  for (const t of Object.keys(tables)) delete tables[t];
  uploadResult = { error: null };
}

/** A chainable table query. Records every step, resolves when awaited. */
function query(table) {
  const call = { op: "query", table, steps: [] };
  calls.push(call);
  const q = new Proxy({}, {
    get(_, step) {
      if (step === "then") {
        // A function gets the recorded steps, for tables a test needs to behave
        // differently per query. It returns { data, error }.
        const t = tables[table];
        const p = Promise.resolve(typeof t === "function" ? t(call.steps) : { data: t ?? null, error: null });
        return p.then.bind(p);
      }
      return (...args) => {
        call.steps.push([step, ...args]);
        return q;
      };
    },
  });
  return q;
}

export function createClient() {
  return {
    from: query,
    rpc: (name) => query(name),
    storage: {
      from(bucket) {
        return {
          async upload(path, bytes, opts) {
            calls.push({ op: "upload", bucket, path, size: bytes?.length, opts });
            return uploadResult;
          },
          async remove(paths) {
            calls.push({ op: "remove", bucket, paths });
            return { error: null };
          },
        };
      },
    },
  };
}
