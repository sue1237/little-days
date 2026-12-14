import "./records.ts";
import "./map.ts";
import { app } from "./app.ts";
app.listen(
  Number(process.env.PORT || 3000),
  process.env.HOST || "127.0.0.1",
  () => console.log("小日子服务已启动"),
);
