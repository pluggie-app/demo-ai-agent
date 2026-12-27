import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";

const TYPES: Record<string, string> = {
  ".css": "text/css",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".txt": "text/plain",
};
const ROOT = resolve("public");

/** A file from `public/`, as Cloudflare serves it in production; null when there is none. */
async function asset(pathname: string): Promise<Response | null> {
  const file = resolve(ROOT, `.${pathname}`);
  const type = TYPES[extname(file)];
  if (!type || !file.startsWith(ROOT + sep)) return null;
  try {
    return new Response(new Uint8Array(await readFile(file)), { headers: { "content-type": type } });
  } catch (err) {
    if (err instanceof Error && "code" in err && err.code === "ENOENT") return null;
    throw err;
  }
}

/** Runs a fetch handler and the static files on a local port. */
export function serve(app: (request: Request) => Promise<Response>, port: number): void {
  createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const hasBody = req.method !== "GET" && req.method !== "HEAD";
    const request = new Request(`http://localhost:${port}${req.url ?? "/"}`, {
      method: req.method,
      headers: Object.fromEntries(
        Object.entries(req.headers).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])),
      ),
      body: hasBody ? Buffer.concat(chunks) : undefined,
    });
    const response = (await asset(new URL(request.url).pathname)) ?? (await app(request));
    res.setHeaders(response.headers);
    res.writeHead(response.status);
    res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(port, () => process.stdout.write(`Beacon on http://localhost:${port}\n`));
}
