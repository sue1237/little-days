import { chromium } from "playwright";
import { once } from "node:events";
import bcrypt from "bcryptjs";
import assert from "node:assert/strict";
delete process.env.DATABASE_URL;
delete process.env.AMAP_KEY;
process.env.LOCAL_DB = "memory://";
const { app } = await import("../server/app.ts");
await import("../server/records.ts");
const { query, close } = await import("../server/db.ts");
const password = crypto.randomUUID();
await query(
  "insert into users(username,nickname,hash,admin) values('admin','管理员',$1,true)",
  [await bcrypt.hash(password, 5)],
);
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 850 },
  });
  page.setDefaultTimeout(4500);
  page.on("pageerror", (e) => console.error(e.message));
  const click = (label) =>
    page.getByText(label, { exact: true }).first().click();
  const input = (label, text) => page.getByLabel(label).first().fill(text);
  async function snap(name) {
    await page.screenshot({ path: "data/" + name + ".png" });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  async function login(username) {
    await page.getByPlaceholder("请输入用户名").fill(username);
    await page.getByPlaceholder("请输入密码").fill(password);
    await click("登录");
  }
  try {
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.waitForSelector(".signin");
    await snap("desktop");
    await login("admin");
    await click("创建用户");
    await input("用户名", "little");
    await input("昵称", "小满");
    await input("密码", password);
    await click("确认保存");
    await page.waitForSelector(".account");
    await page.getByTitle("退出登录").click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForSelector(".signin");
    await snap("mobile");
    await login("little");
    await click("记一笔");
    await input("地点名称", "山下咖啡");
    await page.locator(".editor select").selectOption({ label: "咖啡" });
    await input("经度", "116.3");
    await input("纬度", "39.9");
    await input("详细地址", "北京市");
    await click("确认保存");
    await click("山下咖啡");
    await click("又来啦");
    await click("确认保存");
    await page
      .getByText(/2 次到访/)
      .first()
      .waitFor();
    await page.keyboard.press("Escape");
    await page.waitForSelector(".ant-modal", { state: "hidden" });
    await snap("home");
    await click("吃喝");
    await click("山下咖啡");
    await click("删除地点");
    await click("确认删除");
    await page.waitForSelector(".empty");
    // 仅在测试中替代第三方 SDK，实际坐标仍通过 HTTP 保存进数据库。
    await page.route("**/api/map-config", (route) =>
      route.fulfill({ json: { key: "test" } }),
    );
    await page.route("https://webapi.amap.com/**", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: `
const pos={getLng:()=>120.23,getLat:()=>30.36}
window.AMap={
 Map:class{constructor(el){this.el=el}on(k,fn){if(k==='click')this.el.onclick=()=>fn({lnglat:pos})}add(){}destroy(){}setZoomAndCenter(){}clearMap(){}setFitView(){}},
 Marker:class{on(){}setPosition(){}},Pixel:class{},
 Geocoder:class{getAddress(point,cb){cb('complete',{regeocode:{formattedAddress:'回填的地址'}})}},
 PlaceSearch:class{search(name,cb){cb('complete',{poiList:{pois:[{name:'测试公园',location:pos}]}})}}
};window.initLittleDays()`,
      }),
    );
    await click("玩乐");
    await click("记一笔");
    await input("地点名称", "公园");
    await page.locator(".editor select").selectOption({ label: "公园" });
    await page.getByText(/在地图搜索/).click();
    await page
      .getByText(/测试公园/)
      .first()
      .click();
    await page.locator(".map").click();
    await page.waitForFunction(
      () =>
        document.querySelector(".editor input[type=number]").value === "120.23",
    );
    assert.equal(await page.getByLabel("详细地址").inputValue(), "回填的地址");
    await click("确认保存");
    await page.locator(".card").waitFor();
    assert.equal((await query("select lat from places"))[0].lat, 30.36);
    console.log("browser OK");
  } catch (e) {
    console.error((await page.locator("body").innerText()).slice(0, 600));
    throw e;
  }
} finally {
  await browser.close();
  server.close();
  await close();
}
