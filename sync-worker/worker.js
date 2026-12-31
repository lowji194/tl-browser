// Zero-Knowledge E2EE Sync Backend for CRBrowser (Cloudflare Worker + R2)
// Stores ONLY opaque AES-256-GCM ciphertext; server never sees plaintext data.
const MAX_BYTES = 16 * 1024 * 1024; // 16 MB safety limit
const OBJECT_KEY = "sync-bundle.crbsync";

function timingSafeEqual(a, b) {
  const enc = new TextEncoder();
  const ab = enc.encode(a || "");
  const bb = enc.encode(b || "");
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return new Response(JSON.stringify({ ok: true }), {
        headers: { "content-type": "application/json" },
      });
    }
    if (url.pathname !== "/bundle") {
      return new Response("Not Found", { status: 404 });
    }

    const expected = env.SYNC_TOKEN || "";
    const auth = request.headers.get("Authorization") || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    if (!expected || !timingSafeEqual(token, expected)) {
      return new Response(JSON.stringify({ error: "unauthorized" }), {
        status: 401,
        headers: { "content-type": "application/json" },
      });
    }

    if (request.method === "GET") {
      const obj = await env.SYNC_BUCKET.get(OBJECT_KEY);
      if (!obj) return new Response("Not Found", { status: 404 });
      return new Response(obj.body, {
        status: 200,
        headers: {
          "content-type": "application/json",
          etag: obj.httpEtag,
          "cache-control": "no-store",
        },
      });
    }

    if (request.method === "PUT") {
      const text = await request.text();
      if (!text || text.length > MAX_BYTES) {
        return new Response(JSON.stringify({ error: "invalid_size" }), {
          status: 413,
          headers: { "content-type": "application/json" },
        });
      }
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        return new Response(JSON.stringify({ error: "invalid_json" }), {
          status: 400,
          headers: { "content-type": "application/json" },
        });
      }
      if (parsed.format !== "crbsync-v1" || !parsed.ciphertext_b64) {
        return new Response(JSON.stringify({ error: "invalid_format" }), {
          status: 400,
          headers: { "content-type": "application/json" },
        });
      }

      const ifMatch = request.headers.get("If-Match");
      if (ifMatch) {
        const cur = await env.SYNC_BUCKET.head(OBJECT_KEY);
        if (cur && cur.httpEtag !== ifMatch) {
          return new Response(JSON.stringify({ error: "conflict" }), {
            status: 412,
            headers: {
              "content-type": "application/json",
              etag: cur.httpEtag,
            },
          });
        }
      }

      const put = await env.SYNC_BUCKET.put(OBJECT_KEY, text, {
        httpMetadata: { contentType: "application/json" },
      });
      return new Response(JSON.stringify({ ok: true, etag: put.httpEtag }), {
        status: 200,
        headers: {
          "content-type": "application/json",
          etag: put.httpEtag,
          "cache-control": "no-store",
        },
      });
    }

    return new Response("Method Not Allowed", { status: 405 });
  },
};
