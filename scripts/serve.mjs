import { createServer } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import worker from "../dist/server/index.js";

const host = "127.0.0.1";
const portText = process.env.PORT ?? "4173";
const port = Number(portText);
if (!/^\d+$/.test(portText) || port > 65535) {
  console.error("PORT 必须是 0 到 65535 之间的整数。");
  process.exit(1);
}

function requestBody(incoming) {
  const chunks = incoming.iterator({ destroyOnReturn: false });
  // A Worker can stop reading a request while still returning an error response.
  return new ReadableStream({
    async pull(stream) {
      const { done, value } = await chunks.next();
      if (done) stream.close();
      else stream.enqueue(value);
    },
    cancel() {
      return chunks.return();
    }
  }, { highWaterMark: 0 });
}

const server = createServer(async (incoming, outgoing) => {
  const base = new URL(`http://${host}:${server.address().port}`);
  if (incoming.headers.host !== base.host || incoming.headersDistinct.host?.length !== 1 ||
      !incoming.url?.startsWith("/")) {
    outgoing.writeHead(400).end();
    return;
  }

  const method = incoming.method;
  if (!["GET", "HEAD", "POST"].includes(method)) {
    outgoing.writeHead(405, { Allow: "GET, HEAD, POST" }).end();
    return;
  }

  const abort = new AbortController();
  outgoing.once("close", () => {
    if (!outgoing.writableFinished) abort.abort();
  });

  try {
    const headers = new Headers(incoming.headers);
    // Only the loopback server supplies the account, regardless of client headers.
    headers.set("oai-authenticated-user-id", "local");
    const options = { method, headers, signal: abort.signal };
    if (method === "POST") {
      options.body = requestBody(incoming);
      options.duplex = "half";
    }

    const response = await worker.fetch(new Request(base.origin + incoming.url, options));
    if (outgoing.destroyed) return;
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) await pipeline(Readable.fromWeb(response.body), outgoing);
    else outgoing.end();
  } catch {
    if (outgoing.destroyed) return;
    if (outgoing.headersSent) outgoing.destroy();
    else outgoing.writeHead(500).end();
  } finally {
    if (!incoming.readableEnded && !incoming.destroyed) incoming.resume();
  }
});

server.on("error", (error) => {
  console.error(`译伴无法启动（${error.code ?? "未知错误"}）。`);
  process.exitCode = 1;
});
server.listen(port, host, () => {
  console.log(`译伴可在 http://${host}:${server.address().port} 打开。`);
});
