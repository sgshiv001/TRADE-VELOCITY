import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { waitForLiveBackend } from "../dist/live-connection.js";

async function serve(t, handler) {
  const server = createServer(handler);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

test("waits for JSON readiness through a host wake page and a database startup", {timeout: 12_000}, async t => {
  const requests = [];
  const results = [
    [200, "text/html", "<html>Waking service</html>"],
    [503, "application/json", '{"status":"starting"}'],
    [200, "application/json", '{"status":"ready","storage":"postgresql"}'],
  ];
  const origin = await serve(t, (request, response) => {
    const [status, type, body] = results[requests.length] ?? results.at(-1);
    requests.push(request.url);
    response.writeHead(status, {"Content-Type": type}).end(body);
  });
  await waitForLiveBackend(origin, AbortSignal.timeout(10_000));
  assert.deepEqual(requests, ["/api/ready", "/api/ready", "/api/ready"]);
});

test("stops waiting when leaving the live workspace", {timeout: 3000}, async t => {
  const controller = new AbortController();
  const origin = await serve(t, (_request, _response) => controller.abort());
  await assert.rejects(waitForLiveBackend(origin, controller.signal), {name: "AbortError"});
});
