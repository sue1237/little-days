import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
process.env.LOCAL_DB = "memory://";
delete process.env.DATABASE_URL;
process.env.ADMIN_PASSWORD = "test-pass-only";
import bcrypt from "bcryptjs";
const { app } = await import("../server/app.ts");
await import("../server/records.ts");
const { query, close } = await import("../server/db.ts");
test("权限和记录", async (t) => {
  const s = app.listen(0, "127.0.0.1");
  await once(s, "listening");
  t.after(async () => {
    s.close();
    await close();
  });
  const password = process.env.ADMIN_PASSWORD;
  await query(
    "insert into users(username,nickname,hash,admin) values('admin','admin',$1,true)",
    [await bcrypt.hash(password, 5)],
  );
  function client() {
    let cookie = "";
    return async (path, body, status = 200, method = body ? "POST" : "GET") => {
      const r = await fetch(
        "http://127.0.0.1:" + s.address().port + "/api/" + path,
        {
          method,
          headers: {
            cookie,
            "Content-Type": "application/json",
            "X-Atlas": "1",
          },
          body: JSON.stringify(body),
        },
      );
      if (r.headers.has("set-cookie"))
        cookie = r.headers.get("set-cookie").split(";")[0];
      const data = r.headers.get("content-type")?.includes("json")
        ? await r.json()
        : await r.arrayBuffer();
      assert.equal(r.status, status, path + JSON.stringify(data));
      return data;
    };
  }
  const admin = client(),
    a = client(),
    b = client();
  await a("me", undefined, 401);
  await admin("login", { username: "admin", password });
  await admin("places", undefined, 403);
  for (const [username, c] of [
    ["alice", a],
    ["bob", b],
  ]) {
    await admin("users", {
      username,
      password,
      nickname: username,
      active: true,
    });
    await c("login", { username, password });
    await c("users", undefined, 403);
    await c("Users", undefined, 404);
  }
  const place = {
    name: "春日",
    kind: "玩乐",
    category: "公园",
    lng: 116.42,
    lat: 39.92,
    address: "北京",
  };
  const v = { visited: "2026-03-04T15:40", rating: 4 };
  const img =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const { placeId } = await a("visits", { place, ...v, images: [img, img] });
  await a(
    "visits",
    { placeId, ...v, images: ["data:image/png;base64,YQ=="] },
    422,
  );
  await b("visits", { placeId, ...v }, 404);
  await b("images/1", undefined, 404);
  await a("images/1");
  assert.deepEqual(await b("places"), []);
  const second = await a("visits", { placeId, ...v, rating: 5 });
  const [p] = await a("places");
  assert.equal(p.total, 2);
  assert.equal(p.score, 4.5);
  assert.equal(p.lng, place.lng);
  await b("places/1", undefined, 404, "DELETE");
  await a("visits/" + second.id, v, 200, "PUT");
  await a("visits/" + second.id, undefined, 200, "DELETE");
  await a("places/1", undefined, 200, "DELETE");
  await a("images/1", undefined, 404);
  await admin(
    "users/2",
    { username: "alice", nickname: "alice", active: false },
    200,
    "PUT",
  );
  await a("me", undefined, 401);
});
