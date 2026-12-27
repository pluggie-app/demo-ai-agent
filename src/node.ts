import { createServer } from "node:http";
import { depsFromEnv, handle } from "./agent/app.js";

const deps = depsFromEnv({
  PLUGGIE_API_URL: process.env.PLUGGIE_URL,
  PLUGGIE_TOKEN: process.env.AGENT_ENV_TOKEN,
  PLUGGIE_ENVIRONMENT_ID: process.env.PLUGGIE_ENVIRONMENT_ID,
});
const port = Number(process.env.PORT ?? 8787);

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
  const response = await handle(request, deps);
  res.setHeaders(response.headers);
  res.writeHead(response.status);
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, () => process.stdout.write(`Beacon Support on http://localhost:${port}\n`));
