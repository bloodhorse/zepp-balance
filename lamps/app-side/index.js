import { BaseSideService } from "@zeppos/zml/base-side";

// do NOT import @zos/utils — rollup will leave it as unresolved external and JSCore
// will crash silently on load. Use console.log for logging.
function log(msg) {
  console.log("[LAMPS-SIDE " + Date.now() + "] " + msg);
}

// ntfy message body is a 4-bit string like "1010" (heart, moon, bolt, cross).
// Convenient snapshot for Android widget: read the latest message and
// know all 4 lamp states without replaying event history.
const NTFY_URL = "https://ntfy.sh/your-ntfy-topic";

AppSideService(
  BaseSideService({
    onInit() { log("onInit"); },
    onRun() { log("onRun"); },
    onDestroy() { log("onDestroy"); },
    onRequest(req, res) {
      try {
        const method = req && req.method;
        log("onRequest method=" + method + " payload=" + JSON.stringify(req || {}));
        if (method === "set") {
          const lamp = (req && req.lamp) || "lamp";
          const state = (req && req.state) || "off";
          const bits = String((req && req.bits) || "0000");
          log("queue lamp=" + lamp + " state=" + state + " bits=" + bits);
          res(null, { ok: 1, queued: 1, lamp, state, bits });
          fetch(NTFY_URL, {
            method: "POST",
            body: bits,
          })
            .then((r) => {
              log("ntfy ok status=" + r.status + " bits=" + bits);
            })
            .catch((e) => {
              log("ntfy FAIL " + String(e) + " bits=" + bits);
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
