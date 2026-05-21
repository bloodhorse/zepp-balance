import { BaseSideService } from "@zeppos/zml/base-side";

const PING_URL = "https://mac.tail004a72.ts.net/ping";

// wrapper so every line in Developer Mode is tagged and has a timestamp
function log(msg) {
  console.log("[CCU-SIDE " + Date.now() + "] " + msg);
}

AppSideService(
  BaseSideService({
    onInit() {
      log("onInit START");
      try {
        // network beacon directly from onInit:
        // if "beacon ok" appears in Developer Mode — side service started and has network.
        // if only "onInit START" and silence — crashed before beacon or network is dead.
        log("beacon launching...");
        fetch(PING_URL)
          .then((r) => {
            log("beacon ok status=" + r.status);
            return r.json();
          })
          .then((j) => log("beacon body=" + JSON.stringify(j)))
          .catch((e) => log("beacon FAIL err=" + String(e)));
        log("beacon launched (async)");
      } catch (e) {
        log("onInit beacon EXCEPTION: " + String(e));
      }
      log("onInit END");
    },

    onRun() {
      log("onRun");
    },

    onDestroy() {
      log("onDestroy");
    },

    onRequest(req, res) {
      try {
        const method = req && req.method;
        log("onRequest ENTER method=" + method + " req=" + JSON.stringify(req));
        if (method === "ping") {
          log("ping: calling res()...");
          res(null, { ok: 1, ts: Date.now() });
          log("ping: res() called OK");
        } else {
          log("unknown method, rejecting");
          res("unknown method: " + method);
        }
      } catch (e) {
        log("onRequest EXCEPTION: " + String(e));
        try { res("exception: " + String(e)); } catch (_) {}
      }
    },
  })
);
