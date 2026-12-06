// Web storage, wrapped (§7.6.1): any failure (a throwing method, or the `localStorage` getter itself when site data is
// blocked) means the defaults. The engine's one way to read and write storage. The lazy send path gets it passed in
// (`contact.ts` imports nothing the engine also imports).

export type SafeStore = {
  get(k: string): string | null;
  set(k: string, v: string): void;
  remove(k: string): void;
};

function wrap(area: () => Storage): SafeStore {
  return {
    get(k) {
      try {
        return area().getItem(k);
      } catch {
        return null;
      }
    },
    set(k, v) {
      try {
        area().setItem(k, v);
      } catch {
        /* the defaults stand */
      }
    },
    remove(k) {
      try {
        area().removeItem(k);
      } catch {
        /* the defaults stand */
      }
    },
  };
}

export const local = wrap(() => localStorage);
export const session = wrap(() => sessionStorage);
