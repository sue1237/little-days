import { app } from "./app.ts";
import { query } from "./db.ts";
import { createHash } from "node:crypto";
import { rateLimit } from "express-rate-limit";
// 安全密钥只在服务端追加。固定目标域名，不向上游转发 Cookie。
app.get(
  /^\/_AMapService\/(.+)$/,
  rateLimit({ limit: 180, windowMs: 60000 }),
  async (req, res) => {
    const code = process.env.AMAP_SECURITY_CODE;
    const key = process.env.AMAP_KEY;
    if (!code || !key) return res.sendStatus(503);
    const sid = req.headers.cookie?.match(/(?:^|; )sid=([a-f0-9]+)/)?.[1] || "";
    const [u] = await query(
      "select uid from sessions join users on users.id=uid where token=$1 and active and not admin and expires>now()",
      [createHash("sha256").update(sid).digest("hex")],
    );
    if (!u) return res.sendStatus(401);
    const target = new URL("https://restapi.amap.com");
    target.pathname = "/" + req.params[0];
    target.search = new URL(req.originalUrl, "http://localhost").search;
    target.searchParams.set("key", key);
    target.searchParams.set("jscode", code);
    try {
      const upstream = await fetch(target, {
        redirect: "error",
        signal: AbortSignal.timeout(9000),
      });
      res
        .status(upstream.status)
        .set(
          "Content-Type",
          upstream.headers.get("content-type") || "application/json",
        )
        .send(Buffer.from(await upstream.arrayBuffer()));
    } catch {
      res.sendStatus(502);
    }
  },
);
