self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

let storedTag = null;

self.addEventListener("message", (event) => {
  if (event.data?.type === "SET_TAG") {
    storedTag = event.data.tag;
    event.ports[0]?.postMessage({ ok: true, tag: storedTag });
  } else if (event.data?.type === "GET_TAG") {
    event.ports[0]?.postMessage({ ok: true, tag: storedTag });
  }
});
