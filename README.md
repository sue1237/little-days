# 小日子 · Little Days

记下每一口美味，收藏每一次出发。

## 本地启动

需要 Node.js 22.23 或更新的 22.x 和 npm。在项目根目录运行以下命令。

```sh
npm ci
npm run build
npm run admin
npm start
```

打开 http://127.0.0.1:3000 。首次初始化会输出 admin 的随机密码，请妥善保存。再次执行不会覆盖已有密码。先用管理员创建普通用户，再退出并用普通账号记录。若要重置管理员，先停止本地服务，再运行 `npm run admin -- --reset`，旧会话会被注销。可通过 ADMIN_PASSWORD 指定初始或重置密码，至少 10 字符且不超过 72 字节。普通用户密码至少 8 字符。不要把密码提交到仓库。

默认不需要 .env。要修改配置，把 .env.example 复制为 .env。开发时保留后端默认端口，另开终端运行 `npm run dev`，打开 Vite 输出的地址。前端开发服务转发 /api 和 /_AMapService 到后端。单独运行 npm start 使用上次构建的 web/dist。

## 数据与地图

- 未设置 DATABASE_URL 时使用 PGlite，数据在 data/postgres，同一目录只能由一个进程打开。照片默认存入 data/images。停止应用后备份整个 data 目录和自定义 UPLOAD_DIR。外部 PostgreSQL 使用独立空库及有建表权限的账户，把连接串填入 DATABASE_URL。切换数据库不会复制原来的记录。
- 初始化管理员和启动 API 都会执行 db/001.sql。脚本可重复执行。已有 PostgreSQL 也可执行 `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/001.sql`。升级前先备份。当前只有首版建表脚本。
- 高德开放平台申请 Web 端 JS API Key，配置站点域名，填写 AMAP_KEY 和 AMAP_SECURITY_CODE，重启服务并刷新页面。JS Key 会发给登录用户，安全密钥由 server/map.ts 在服务端追加。无配置时可手动录入 GCJ-02 坐标和地址。未经转换的 GPS 坐标可能产生偏移。真实环境请检查搜索、定位图钉、拖动、地址回填及保存后重开位置。
- 每次到访最多 8 张照片，JPG、PNG、WebP 单张最多 5 MB，合计建议不超过 16 MB。Sharp 校验并转为 WebP，最大边 2000 像素，不保留原图和 EXIF。对象存储可替换 server/photos.ts 中的 save/read/remove。到访时间按录入的当地墙钟时间保存，不做跨时区转换。
- 删除最后一次到访会保留地点。删除地点会删除其全部到访和照片。用户停用或重置密码会注销原会话。管理员只能管理普通账号，不提供浏览私人记录的接口。

## Linux 与 Docker Compose

### 阿里云公网 IP 入口

专用入口为 https://139.224.104.168:8088/ 。确认此 IP 指向当前 Linux 服务器，公网 TCP 80 可用于证书验证且没有其他服务占用。TCP 8088 用于 HTTPS，按需限制来源。无需开放 18088、3000、5432。中国内地服务器上线前请向阿里云确认备案及接入要求。

在项目根目录执行 `bash https.sh`。脚本优先复用已有镜像，设置 WEB_PORT=18088 和 SECURE_COOKIE=true，并通过独立 Caddy 容器代理到本机。80 端口需要保留用于续期。证书保存在独立卷中。请勿执行 down -v。检查网关日志可用 `docker compose -p little-days-https -f compose.https.yaml logs --tail=50 gateway`。日常更新应用仍使用 bash update.sh。已有网站占用 80 时，先保留该网站，另行配置证书验证。

### 通用部署

服务器需要 Bash、Docker Engine、Compose v2、openssl、curl 和 tar。把部署包解压到 /opt/little-days，在该目录执行以下命令。

```sh
bash deploy.sh --init
vi .env
bash deploy.sh
```

--init 只准备配置并检查 Compose，自动生成数据库密码。默认配置可直接运行 bash deploy.sh。填写服务器上的 /opt/little-days/.env，保留 POSTGRES_PASSWORD，按需填写 AMAP_KEY、AMAP_SECURITY_CODE。HTTPS 站点设置 SECURE_COOKIE=true，使用宿主机反向代理转发到 http://127.0.0.1:8088，上传请求上限至少 24 MB。首次部署会显示 admin 的随机密码，请及时保存。重置密码可执行 `docker compose exec api node server/admin.ts --reset`。本地账户不会同步。

Docker 网页端口默认 8088。可在服务器 .env 设置 WEB_PORT，执行 `docker compose up -d --no-deps web` 后同步修改宿主机反向代理目标。无需对公网开放该端口。

更新时将新版包覆盖解压至原目录，保留 .env 和 backups，然后执行 `bash update.sh`。仅修改 .env 后也可执行此命令。脚本使用当前目录的代码，不自动拉取远端。构建成功后暂停 API，备份数据库和照片，再启动服务。backups 下含 complete 标记的目录包含 days.dump 和 photos.tar。备份失败时尝试恢复原 API 并终止更新。新版本启动失败不会自动回滚。请定期将备份和 .env 分别安全保存到异地，并检查磁盘空间。不要对有数据的部署执行 down -v。

## 结构和接口

web 使用 Vue 3、TypeScript、Pinia、Vue Router、Ant Design Vue、Axios。server 使用 TypeScript 严格模式和 Node.js 原生类型擦除，直接运行 .ts 文件。开发时可用 `npm run dev:server` 监听后端改动，用 `npm run check:server` 单独检查类型。后端使用 Express、Zod 和参数化 SQL。外部 PostgreSQL 通过 pg 访问，测试使用内存 PostgreSQL。用户关联会话和地点，地点通过用户与地点复合外键关联多次到访，到访关联多张照片。平均分和次数实时聚合。当前按账号一次加载地点和到访文字，图片单独鉴权读取。大规模历史建议后续改成分页。

API 前缀为 /api。写请求使用 JSON 和 X-Atlas: 1。登录设置 HttpOnly 会话 Cookie，最长 7 天。失败返回 {error} 与 HTTP 400、401、403、404、409、413、422、429 或 500。

| 方法与路径 | 输入 | 成功结果 |
| --- | --- | --- |
| POST /login，POST /logout | username 和 password，退出无需参数 | ok |
| GET /me，GET /users | 无 | 当前用户，管理员可获取普通用户列表 |
| POST /users，PUT /users/:id | username、nickname、active、password，更新可省略密码 | id 或 ok |
| GET /places | 无 | 当前用户地点数组，含 total、score、visits 和照片链接 |
| PUT /places/:id | name、kind、category、address、lng、lat | ok |
| POST /visits | visited（YYYY-MM-DDTHH:mm）、rating（1 至 5）、remark、images，另传 place 对象或 placeId | id 和 placeId |
| PUT /visits/:id | 同上，无需地点，images 为保留的原图链接及新图 data URL 数组 | id 和 placeId |
| DELETE /places/:id 或 /visits/:id | 无 | ok |
| GET /images/:id | 无 | WebP |
| GET /map-config | 无 | key、proxy |

## 验证

运行 `npm test` 测试账号权限、隔离、统计、照片读写与异常回滚。运行 `npm run build` 后用 `node tests/browser.js` 在已安装的 Edge 中无头验证桌面及手机宽度流程。可设置 BROWSER_CHANNEL=chrome 使用 Chrome。浏览器测试在 data 下输出截图，测试账号仅在内存中存在。地图 SDK 在自动化测试中由测试替身模拟。
