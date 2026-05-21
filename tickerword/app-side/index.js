import { BaseSideService } from "@zeppos/zml/base-side";

// use console.log for logs — do NOT import @zos/utils in app-side,
// rollup will leave it as unresolved external and JSCore will crash silently on load.
function log(msg) {
  console.log("[TICKER-SIDE " + Date.now() + "] " + msg);
}

// mac tailscale IP. iPhone must be in the same tailnet.
const WORD_URL = "http://YOUR_TAILSCALE_IP:9779/";
const FETCH_TIMEOUT_MS = 5000;

function fetchWithTimeout(url, options, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn) => (arg) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(arg);
    };
    const timer = setTimeout(finish(() => {
      reject(new Error("fetch timeout " + timeoutMs + "ms"));
    }), timeoutMs);

    fetch(url, options)
      .then(finish(resolve))
      .catch(finish(reject));
  });
}

AppSideService(
  BaseSideService({
    onInit() { log("onInit"); },
    onRun() { log("onRun"); },
    onDestroy() { log("onDestroy"); },
    onRequest(req, res) {
      try {
        const method = req && req.method;
        log("onRequest method=" + method);
        if (method === "fetchWord") {
          const t0 = Date.now();
          fetchWithTimeout(WORD_URL, { method: "GET" }, FETCH_TIMEOUT_MS)
            .then((r) => {
              const dt = Date.now() - t0;
              log("status=" + r.status + " dt=" + dt + "ms");
              if (!r.ok) {
                res(null, { ok: 0, error: "http " + r.status });
                return;
              }
              return r.text().then((text) => {
                res(null, { ok: 1, word: String(text || ""), dt: dt });
              });
            })
            .catch((e) => {
              const dt = Date.now() - t0;
              const msg = String(e);
              log("FAIL dt=" + dt + "ms " + msg);
              res(null, { ok: 0, error: msg, dt: dt });
            });
        } else {
          res("unknown method: " + method);
        }
      } catch (e) {
        log("onRequest EXCEPTION " + String(e));
        try { res("exception: " + String(e)); } catch (_) {}
      }
    },
  }),
);
