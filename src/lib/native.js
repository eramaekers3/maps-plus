// The iPhone app (ios/) shows this same site and adds `window.plusNative`. In Safari and the
// home-screen version it isn't there, and everything here does nothing.
const bridge = typeof window !== 'undefined' ? window.plusNative : undefined;

/** True inside the iPhone app. */
export const isNative = !!bridge;

/** Asks the phone to do something. Resolves with its answer; rejects with a readable message. */
export const ask = (name, args = {}) =>
  bridge
    ? bridge.send(name, args).catch((e) => {
        throw new Error((e && e.message) || String(e));
      })
    : Promise.reject(new Error('Only in the iPhone app.'));

/** Same, for things where it doesn't matter if it fails. */
export const tell = (name, args = {}) => (bridge ? bridge.send(name, args).catch(() => null) : Promise.resolve(null));
