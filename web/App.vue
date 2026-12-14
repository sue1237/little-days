<script setup lang="ts">
import { computed, ref, watch, nextTick } from "vue";
import { useRoute, useRouter } from "vue-router";
import { message, Modal } from "ant-design-vue";
import {
  House,
  MapPinned,
  Utensils,
  Coffee,
  Trees,
  Plus,
  UserRound,
  LockKeyhole,
  Eye,
  EyeOff,
  ArrowRight,
  LogOut,
  MapPin,
  CalendarDays,
  Search,
  ChevronRight,
} from "lucide-vue-next";
import { api, useBook, type User, type Visit, type Place } from "./model";
import { defineAsyncComponent } from "vue";
const Editor = defineAsyncComponent(() => import("./Editor.vue"));
import MapView from "./MapView.vue";
import categories from "../categories.json";
const book = useBook(),
  route = useRoute(),
  router = useRouter();
const username = ref(""),
  password = ref(""),
  show = ref(false),
  busy = ref(false),
  error = ref("");
const mode = ref(""),
  detailId = ref(0),
  editing = ref<Place>(),
  visit = ref<Visit>(),
  user = ref<User>();
const tabs = [
  ["/", "首页", House],
  ["/food", "吃喝", Utensils],
  ["/fun", "玩乐", Trees],
  ["/map", "足迹地图", MapPinned],
] as const;
const page = computed(
  () => tabs.find((t) => t[0] === route.path)?.[1] || "首页",
);
const keyword = ref(""),
  category = ref(""),
  rating = ref(0),
  sort = ref("最近到访"),
  type = ref(""),
  since = ref("");
const kind = computed(() =>
  page.value === "吃喝" || page.value === "玩乐" ? page.value : type.value,
);
function reset() {
  keyword.value = category.value = type.value = since.value = "";
  rating.value = 0;
  sort.value = "最近到访";
}
watch(page, () => {
  reset();
  detailId.value = 0;
});
const last = (p: Place) => p.visits[0]?.visited.replace("T", " ") || "暂无到访";
const filtered = computed(() =>
  book.places
    .filter(
      (p) =>
        (!kind.value || p.kind === kind.value) &&
        (!category.value || category.value === p.category) &&
        (!rating.value || p.score >= rating.value) &&
        (!since.value || p.visits[0]?.visited >= since.value) &&
        [p.name, p.address, p.category]
          .join(" ")
          .toLowerCase()
          .includes(keyword.value.toLowerCase()),
    )
    .sort((a, b) =>
      sort.value === "常去优先"
        ? b.total - a.total
        : (b.visits[0]?.visited || "").localeCompare(
            a.visits[0]?.visited || "",
          ),
    ),
);
const detail = computed(() => book.places.find((p) => p.id === detailId.value));
const timeline = computed(() =>
  book.places
    .flatMap((p) => p.visits.map((v) => ({ p, v })))
    .sort((a, b) => b.v.visited.localeCompare(a.v.visited) || b.v.id - a.v.id),
);
const food = computed(
  () => book.places.filter((p) => p.kind === "吃喝").length,
);
const stats = computed(
  () =>
    [
      ["吃喝地点", food.value, Coffee],
      ["玩乐地点", book.places.length - food.value, Trees],
      ["累计到访", timeline.value.length, CalendarDays],
      ["全部地点", book.places.length, MapPin],
    ] as const,
);
const frequent = computed(() =>
  [...book.places]
    .filter((p) => p.total)
    .sort((a, b) => b.total - a.total)
    .slice(0, 5),
);
const counts = computed(() =>
  [...new Set(book.places.map((p) => p.category))]
    .map((c) => ({
      name: c,
      count: book.places.filter((p) => p.category === c).length,
    }))
    .sort((a, b) => b.count - a.count),
);
const cover = (p: Place) => p.visits.find((v) => v.images.length)?.images[0];
function clear() {
  book.$reset();
  book.loading = false;
  mode.value = "";
  detailId.value = 0;
  reset();
  router.replace("/");
}
api.interceptors.response.use(
  (r) => r,
  (e) => {
    if (e.config?.url !== "/login") {
      if (e.response?.status === 401) clear();
      else message.error(e.response?.data?.error || "连接失败，请稍后重试");
    }
    return Promise.reject(e);
  },
);
book.load();
async function login() {
  busy.value = true;
  error.value = "";
  try {
    await api.post("/login", {
      username: username.value,
      password: password.value,
    });
    password.value = "";
    await book.load();
  } catch (e: any) {
    error.value = e.response?.data?.error || "登录失败，请稍后再试";
  } finally {
    busy.value = false;
  }
}
async function logout() {
  await api.post("/logout");
  clear();
}
function open(title = "记一笔", p?: Place, v?: Visit, u?: User) {
  editing.value = p;
  visit.value = v;
  user.value = u;
  mode.value = title;
}
async function closeEditor() {
  mode.value = "";
  await nextTick();
  document.querySelector<HTMLElement>(".actions button")?.focus();
}
async function refresh() {
  await closeEditor();
  await book.refresh();
}
function remove(p: Place, v?: Visit) {
  Modal.confirm({
    title: v ? "删除这次到访？" : "删除「" + p.name + "」？",
    content: v ? "关联照片会一起删除。" : "所有到访和照片都会删除，无法恢复。",
    okText: "确认删除",
    cancelText: "取消",
    okType: "danger",
    async onOk() {
      await api.delete(v ? "/visits/" + v.id : "/places/" + p.id);
      if (!v) detailId.value = 0;
      await refresh();
      message.success("已删除");
    },
  });
}
const date = (s: string) =>
  s ? new Date(s).toLocaleString("zh-CN") : "尚未登录";
</script>
<template>
  <a-config-provider
    :theme="{ token: { colorPrimary: '#20634f', borderRadius: 12 } }"
  >
    <div v-if="book.loading" class="loading"><a-spin size="large" /></div>
    <main v-else-if="!book.me" class="login">
      <section class="art">
        <div class="brand">
          <img src="/mark.svg" />小日子 <span>Little Days</span>
        </div>
        <div class="quote">记下每一口美味，<br />收藏每一次出发。</div>
      </section>
      <section class="right">
        <form @submit.prevent="login" class="signin">
          <div class="brand">
            <img src="/mark.svg" />小日子 <span>Little Days</span>
          </div>
          <div class="eyebrow">WELCOME BACK</div>
          <h1>欢迎回来</h1>
          <p>登录小日子，继续记录你的生活。</p>
          <label
            >用户名
            <div class="field">
              <UserRound /><input
                required
                v-model.trim="username"
                autocomplete="username"
                placeholder="请输入用户名"
              /></div
          ></label>
          <label
            >密码
            <div class="field">
              <LockKeyhole /><input
                required
                :type="show ? 'text' : 'password'"
                v-model="password"
                autocomplete="current-password"
                placeholder="请输入密码"
              /><button
                type="button"
                aria-label="显示或隐藏密码"
                @click="show = !show"
              >
                <EyeOff v-if="show" /><Eye v-else />
              </button></div
          ></label>
          <div class="danger" role="alert">{{ error }}</div>
          <button class="primary" :disabled="busy">
            {{ busy ? "登录中…" : "登录" }} <ArrowRight />
          </button>
          <small>还没有账号？请联系管理员创建</small>
        </form>
      </section>
    </main>
    <template v-else>
      <header>
        <div class="wrap bar">
          <div class="brand">
            <img src="/mark.svg" />小日子 <span>Little Days</span>
          </div>
          <nav v-if="!book.me.admin">
            <RouterLink v-for="[path, label, icon] in tabs" :to="path"
              ><component :is="icon" />{{ label }}</RouterLink
            >
          </nav>
          <div class="line">
            <strong>{{ book.me.nickname }}</strong
            ><button title="退出登录" aria-label="退出登录" @click="logout">
              <LogOut />
            </button>
          </div>
        </div>
      </header>
      <main class="wrap body">
        <template v-if="book.me.admin">
          <div class="title">
            <h1>用户管理</h1>
            <button class="primary" @click="open('创建用户')">
              <Plus />创建用户
            </button>
          </div>
          <section class="panel">
            <div class="account" v-for="u in book.users">
              <b>{{ u.nickname }} · {{ u.username }}</b
              ><span :class="{ danger: !u.active }">{{
                u.active ? "已启用" : "已停用"
              }}</span
              ><small>创建于 {{ date(u.created) }}</small
              ><small>最近登录 {{ date(u.last_login) }}</small
              ><button
                class="soft"
                @click="open('编辑账号', undefined, undefined, u)"
              >
                编辑 / 重置密码
              </button>
            </div>
            <div v-if="!book.users.length" class="empty">
              <UserRound />
              <h3>还没有普通用户</h3>
              <p>创建第一个账号，登录后就能记录生活。</p>
              <button class="primary" @click="open('创建用户')">
                创建用户
              </button>
            </div>
          </section>
        </template>
        <template v-else>
          <template v-if="page === '首页'">
            <div class="hero">
              <h1>你好，{{ book.me.nickname }}</h1>
              <p>今天，去哪里过个小日子？</p>
              <button class="primary" @click="open()"><Plus />记一笔</button>
            </div>
            <div class="stats">
              <div class="panel" v-for="[label, num, icon] in stats">
                <component :is="icon" />
                <div>
                  <small>{{ label }}</small
                  ><b>{{ num }}</b>
                </div>
              </div>
            </div>
            <div class="columns" v-if="book.places.length">
              <div class="stack">
                <section class="panel">
                  <div class="title">
                    <h2>最近到访</h2>
                    <RouterLink to="/map">查看地图 →</RouterLink>
                  </div>
                  <button
                    class="row"
                    v-for="{ v, p } in timeline.slice(0, 6)"
                    @click="detailId = p.id"
                  >
                    <img v-if="v.images.length" :src="v.images[0]" /><component
                      v-else
                      :is="p.kind === '吃喝' ? Coffee : Trees"
                    />
                    <div>
                      <b>{{ p.name }}</b
                      ><small
                        >{{ v.visited.replace("T", " ") }} ·
                        {{ p.category }}</small
                      ><span class="excerpt">{{ v.remark }}</span>
                    </div>
                    <i>★ {{ v.rating }}</i>
                  </button>
                  <p v-if="!timeline.length">还没有到访记录</p>
                </section>
                <section class="panel">
                  <h2>最近新增地点</h2>
                  <button
                    class="row"
                    v-for="p in book.places.slice(0, 4)"
                    @click="detailId = p.id"
                  >
                    {{ p.name }}<small>{{ p.address }}</small
                    ><ChevronRight />
                  </button>
                </section>
              </div>
              <div class="stack">
                <section class="panel">
                  <h2>常去地点 TOP 5</h2>
                  <button
                    class="row"
                    v-for="(p, i) in frequent"
                    @click="detailId = p.id"
                  >
                    <b>0{{ i + 1 }}</b
                    >{{ p.name }}<small>{{ p.total }} 次</small>
                  </button>
                </section>
                <section class="panel">
                  <h2>分类统计</h2>
                  <div class="line">
                    <span class="badge" v-for="c in counts"
                      >{{ c.name }} · {{ c.count }}</span
                    >
                  </div>
                </section>
                <section class="panel">
                  <h2>生活动态</h2>
                  <p v-for="{ p, v } in timeline.slice(0, 3)">
                    {{ v.visited.slice(5, 10) }}　去了{{ p.name }}，留下
                    {{ v.images.length }} 张照片
                  </p>
                </section>
              </div>
            </div>
          </template>
          <template v-else>
            <div class="title">
              <h1>
                {{ page }} <small>{{ filtered.length }} 个地点</small>
              </h1>
              <button class="primary" @click="open()"><Plus />记一笔</button>
            </div>
            <div class="filters">
              <div class="field">
                <Search /><input
                  placeholder="搜索地点、地址或分类"
                  v-model.trim="keyword"
                />
              </div>
              <select v-if="page === '足迹地图'" v-model="type">
                <option value="">全部类型</option>
                <option>吃喝</option>
                <option>玩乐</option>
              </select>
              <select v-else v-model="category">
                <option value="">全部分类</option>
                <option
                  v-for="c in categories[page as keyof typeof categories]"
                >
                  {{ c }}
                </option>
              </select>
              <select v-model="rating">
                <option :value="0">全部评分</option>
                <option v-for="n in [5, 4, 3, 2, 1]" :value="n">
                  {{ n }} 星及以上
                </option>
              </select>
              <select v-model="sort">
                <option>最近到访</option>
                <option>常去优先</option>
              </select>
              <label v-if="page === '足迹地图'"
                >起始日期 <input type="date" v-model="since" /></label
              ><button @click="reset">重置</button>
            </div>
            <div :class="page === '足迹地图' ? 'atlas' : 'cards'">
              <MapView
                v-if="page === '足迹地图'"
                :points="filtered"
                @select="detailId = $event.id"
              />
              <div :class="page === '足迹地图' ? 'places' : 'contents'">
                <button
                  class="card"
                  v-for="p in filtered"
                  :key="p.id"
                  @click="detailId = p.id"
                >
                  <img v-if="cover(p)" loading="lazy" :src="cover(p)" />
                  <div
                    v-else
                    class="fallback"
                    :class="{ food: p.kind === '吃喝' }"
                  >
                    <component :is="p.kind === '吃喝' ? Coffee : Trees" />
                  </div>
                  <div class="info">
                    <div class="title">
                      <b>{{ p.name }}</b
                      ><i>★ {{ p.score || "—" }}</i>
                    </div>
                    <span class="badge">{{ p.category }}</span>
                    {{ p.total }} 次到访
                    <p>{{ p.address }}</p>
                    <small>{{ last(p) }}</small>
                  </div>
                </button>
              </div>
            </div>
          </template>
          <section class="panel empty" v-if="!filtered.length">
            <MapPinned />
            <h2>
              {{
                book.places.length ? "这里还没有匹配的地点" : "从第一次到访开始"
              }}
            </h2>
            <p>街角的咖啡馆，或是常去的公园，都可以记下来。</p>
            <button class="primary" @click="open()">记一笔</button>
          </section>
        </template>
      </main>
      <a-modal
        v-if="detail"
        open
        :width="660"
        :title="detail.name"
        :footer="null"
        @cancel="detailId = 0"
      >
        <div class="line">
          <span class="badge">{{ detail.category }}</span
          ><i>★ {{ detail.score || "—" }}</i
          >{{ detail.total }} 次到访 · {{ last(detail) }}
        </div>
        <p>{{ detail.address }} · {{ detail.lng }}, {{ detail.lat }}</p>
        <MapView :points="[detail]" />
        <div class="line actions">
          <button class="primary" @click="open('又来啦', detail)">
            <Plus />又来啦</button
          ><button @click="open('编辑地点', detail)">编辑地点</button
          ><button class="danger" @click="remove(detail)">删除地点</button>
        </div>
        <h3>到访历史</h3>
        <section v-for="v in detail.visits" class="history">
          <div class="title">
            {{ v.visited.replace("T", " ") }}<i>{{ "★".repeat(v.rating) }}</i>
          </div>
          <p>{{ v.remark }}</p>
          <div class="line">
            <a-image-preview-group
              ><a-image
                v-for="src in v.images"
                :src="src"
                :width="90"
                :height="90"
            /></a-image-preview-group>
          </div>
          <button @click="open('编辑到访', detail, v)">编辑</button
          ><button class="danger" @click="remove(detail, v)">删除</button>
        </section>
      </a-modal>
      <Editor
        v-if="mode"
        :mode="mode"
        :kind="kind"
        :place="editing"
        :visit="visit"
        :user="user"
        @close="closeEditor"
        @saved="refresh"
      />
    </template>
  </a-config-provider>
</template>
