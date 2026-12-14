import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { query, transaction } from "./db.ts";
declare global {
  namespace Express {
    interface Request {
      token: string;
      uid: number;
    }
  }
}
interface UserRow {
  id: number;
  username: string;
  nickname: string;
  admin: boolean;
  active: boolean;
  created: Date;
  last_login: Date | null;
}
export const app = express(),
  api = express.Router({ caseSensitive: true });
app.use(
  helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }),
);
app.use("/api", api);
export function check(
  value: unknown,
  status = 404,
  message = "未找到该内容",
): asserts value {
  if (!value) throw Object.assign(Error(message), { status });
}
const digest = (v: string) => createHash("sha256").update(v).digest("hex");
const fields = "id,username,nickname,admin,active,created,last_login";
const account = z.object({
  username: z.string().regex(/^[\w.-]{2,40}$/),
  password: z
    .string()
    .min(8)
    .refine((p) => Buffer.byteLength(p) <= 72),
});
api.use(
  (req, res, next) => {
    res.set("Cache-Control", "no-store");
    check(req.method === "GET" || req.get("X-Atlas") === "1", 403, "请求无效");
    req.token = digest(
      req.headers.cookie?.match(/(?:^|; )sid=([a-f0-9]+)/)?.[1] || "",
    );
    next();
  },
  express.json({ limit: "24mb" }),
);
api.post(
  "/login",
  rateLimit({ windowMs: 60000, limit: 20, message: { error: "请稍后再试" } }),
  async (req, res) => {
    const { username, password } = account.parse(req.body);
    const [u] = await query<UserRow & { hash: string }>(
      "select * from users where username=$1",
      [username],
    );
    check(
      u?.active && (await bcrypt.compare(password, u.hash)),
      401,
      "账号或密码错误，或账号已停用",
    );
    const sid = randomBytes(32).toString("hex");
    await query("insert into sessions(token,uid) values($1,$2)", [
      digest(sid),
      u.id,
    ]);
    await query("update users set last_login=now() where id=$1", [u.id]);
    res
      .cookie("sid", sid, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.SECURE_COOKIE === "true",
      })
      .json({ ok: true });
  },
);
api.use(async (req, res, next) => {
  const [user] = await query<UserRow>(
    "select " +
      fields +
      " from users where active and id=(select uid from sessions where token=$1 and expires>now())",
    [req.token],
  );
  check(user, 401, "请重新登录");
  req.uid = user.id;
  if (req.path === "/me") return res.json(user);
  if (req.path === "/logout" && req.method === "POST") {
    await query("delete from sessions where token=$1", [req.token]);
    return res.clearCookie("sid").json({ ok: true });
  }
  check(user.admin === /^\/users(\/|$)/.test(req.path), 403, "没有访问权限");
  next();
});
api.get("/users", async (_, res) =>
  res.json(
    await query<UserRow>(
      "select " + fields + " from users where not admin order by id desc",
    ),
  ),
);
const profile = account.extend({
  nickname: z.string().trim().min(1).max(40),
  active: z.boolean(),
});
api.post("/users", async (req, res) => {
  const u = profile.parse(req.body);
  res.json(
    (
      await query(
        "insert into users(username,nickname,active,hash) values($1,$2,$3,$4) returning id",
        [u.username, u.nickname, u.active, await bcrypt.hash(u.password, 12)],
      )
    )[0],
  );
});
export const id = (v: unknown) =>
  z.coerce.number().int().positive().max(2147483647).parse(v);
api.put("/users/:id", async (req, res) => {
  const u = profile.partial({ password: true }).parse(req.body),
    uid = id(req.params.id);
  const hash = u.password ? await bcrypt.hash(u.password, 12) : null;
  await transaction(async (c) => {
    check(
      (
        await query(
          "update users set username=$1,nickname=$2,active=$3,hash=coalesce($4,hash) where id=$5 and not admin returning id",
          [u.username, u.nickname, u.active, hash, uid],
          c,
        )
      ).length,
    );
    if (hash || !u.active)
      await query("delete from sessions where uid=$1", [uid], c);
  });
  res.json({ ok: true });
});
app.use("/api", (_, res) => res.status(404).json({ error: "接口不存在" }));
app.use(express.static("web/dist"));
app.use(
  (
    e: Error & { status?: number; code?: string },
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    if (e instanceof z.ZodError)
      return res.status(400).json({ error: "请检查必填信息、格式和长度" });
    if (e.code === "23505")
      return res.status(409).json({ error: "账号或地点已存在" });
    if (!e.status) console.error(e.message);
    res.status(e.status || 500).json({
      error:
        e.status === 413
          ? "图片总大小超限"
          : e.status === 400
            ? "输入格式不正确"
            : e.status
              ? e.message
              : "服务暂时不可用",
    });
  },
);
