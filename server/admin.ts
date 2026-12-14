import { query, close } from "./db.ts";
import bcrypt from "bcryptjs";
const password = process.env.ADMIN_PASSWORD || crypto.randomUUID();
if (password.length < 10 || Buffer.byteLength(password) > 72)
  throw Error("管理员密码需要至少10个字符，最多72字节");
if (process.argv.includes("--reset")) {
  const [admin] = await query<{ id: number }>(
    "update users set hash=$1 where username='admin' and admin returning id",
    [await bcrypt.hash(password, 12)],
  );
  if (!admin) throw Error("管理员不存在");
  await query("delete from sessions where uid=$1", [admin.id]);
  console.log("管理员密码已更新", process.env.ADMIN_PASSWORD ? "" : password);
} else {
  const rows = await query(
    "insert into users(username,nickname,hash,admin) values('admin','管理员',$1,true) on conflict do nothing returning id",
    [await bcrypt.hash(password, 12)],
  );
  console.log(
    rows.length
      ? "admin 已创建 " + (process.env.ADMIN_PASSWORD ? "" : password)
      : "管理员已存在",
  );
}
await close();
