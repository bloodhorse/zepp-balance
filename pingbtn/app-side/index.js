import { BaseSideService } from "@zeppos/zml/base-side";

// use console.log for logs — do NOT import @zos/utils in app-side,
// rollup will leave it as unresolved external and JSCore will crash silently on load.
// see cclock/TROUBLESHOOTING.md
function log(msg) {
  console.log("[PING-SIDE " + Date.now() + "] " + msg);
}

const NTFY_URL = "https://ntfy.sh/your-ntfy-topic";
const BEACON_URL = "https://ntfy.sh/";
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
    onInit() {
      log("onInit");
      fetchWithTimeout(BEACON_URL, { method: "GET" }, 2000)
        .then((r) => log("beacon ok status=" + r.status))
        .catch((e) => log("beacon FAIL " + String(e)));
    },
    onRun() { log("onRun"); },
    onDestroy() { log("onDestroy"); },
    onRequest(req, res) {
      try {
        const method = req && req.method;
        log("onRequest method=" + method);
        if (method === "ping") {
          const body = String((req && req.body) || "ping");
          const t0 = Date.now();
          try {
            res(null, { ok: 1, queued: 1, ms: 0 });
          } catch (e) {
            log("res FAIL " + String(e));
          }
          fetchWithTimeout(NTFY_URL, {
            method: "POST",
            body,
          }, FETCH_TIMEOUT_MS)
            .then((r) => {
              const dt = Date.now() - t0;
              log("ntfy status=" + r.status + " ok=" + r.ok + " dt=" + dt + "ms");
            })
            .catch((e) => {
              const dt = Date.now() - t0;
              const msg = String(e);
              log("ntfy FAIL dt=" + dt + "ms " + msg);
            });
        } else if (method === "diag") {
          fetchWithTimeout(BEACON_URL, { method: "GET" }, 2000)
            .then((r) => {
              res(null, { ok: !!r.ok, status: r.status });
            })
            .catch((e) => {
              res(null, { ok: 0, error: String(e) });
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
