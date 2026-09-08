import https from "node:https";
// Fixed public documentation target. Do not accept arbitrary private URLs or log authorization headers.
const started = performance.now();
const stamps = {};
await new Promise((resolve, reject) => {
  const request = https.get(
    "https://example.com/",
    { agent: false, timeout: 5000 },
    (response) => {
      stamps.headers = performance.now() - started;
      response.resume();
      response.on("end", () => {
        stamps.end = performance.now() - started;
        console.log(
          JSON.stringify(
            {
              target: "https://example.com/",
              status: response.statusCode,
              cumulativeMs: stamps,
              phasesMs: {
                dns: stamps.lookup,
                tcp: stamps.connect - stamps.lookup,
                tls: stamps.tls - stamps.connect,
                waitHeaders: stamps.headers - stamps.tls,
                body: stamps.end - stamps.headers,
              },
            },
            null,
            2,
          ),
        );
        resolve();
      });
    },
  );
  request.on("socket", (socket) => {
    socket.once("lookup", () => {
      stamps.lookup = performance.now() - started;
    });
    socket.once("connect", () => {
      stamps.connect = performance.now() - started;
    });
    socket.once("secureConnect", () => {
      stamps.tls = performance.now() - started;
    });
  });
  request.on("timeout", () =>
    request.destroy(new Error("network deadline 5000ms")),
  );
  request.on("error", reject);
});
