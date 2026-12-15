// «Start over»: the app opens as on a first visit — what it keeps in this browser for this version's origin goes: local and
// session storage, its databases, the cookies a script can see (`document.cookie` shows this version's only, ./cookies.ts).
// A page that saves itself as it goes away would bring it all back: cleared once more after its own handlers.

const clear = () => {
  try {
    localStorage.clear();
    sessionStorage.clear();
  } catch {
    // storage is off for this page: nothing is kept
  }
  for (const c of document.cookie.split(/;\s*/)) {
    const name = c.split("=")[0];
    if (name)
      // biome-ignore lint/suspicious/noDocumentCookie: the agent's own wrapper names the cookie for the jar
      document.cookie = `${name}=; Path=/; Max-Age=0`;
  }
};

export function forgetStorage() {
  clear();
  for (const type of ["beforeunload", "pagehide", "unload"]) addEventListener(type, clear);
  void indexedDB
    ?.databases?.()
    .then((all) => {
      for (const { name } of all) if (name) indexedDB.deleteDatabase(name);
    })
    .catch(() => {});
}
