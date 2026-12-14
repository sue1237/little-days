<script setup lang="ts">
import { ref, reactive, computed } from "vue";
import { message } from "ant-design-vue";
import { Camera, X } from "lucide-vue-next";
import MapView from "./MapView.vue";
import { api, useBook, type Place, type Visit, type User } from "./model";
import categories from "../categories.json";
const props = defineProps<{
  place?: Place;
  visit?: Visit;
  user?: User;
  mode: string;
  kind: string;
}>();
const emit = defineEmits(["close", "saved"]);
const book = useBook(),
  busy = ref(false),
  reading = ref(false);
const person = reactive({
  username: props.user?.username || "",
  nickname: props.user?.nickname || "",
  active: props.user?.active ?? true,
  password: "",
});
const p = reactive<Place>(
  props.place
    ? { ...props.place }
    : {
        name: "",
        kind: props.kind === "玩乐" ? "玩乐" : "吃喝",
        category: "",
        lng: null,
        lat: null,
        address: "",
        id: 0,
        total: 0,
        score: 0,
        visits: [],
      },
);
const now = new Date();
const v = reactive(
  props.visit
    ? { ...props.visit, images: [...props.visit.images] }
    : {
        visited: new Date(+now - now.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 16),
        images: [] as string[],
        remark: "",
        rating: 5,
      },
);
const existing = ref(props.place);
const matches = computed(() =>
  book.places.filter((a) => a.name.includes(p.name)).slice(0, 5),
);
async function upload(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = Array.from(input.files || []);
  input.value = "";
  if (
    files.length + v.images.length > 8 ||
    files.some(
      (f) =>
        f.size > 5242880 ||
        !["image/png", "image/jpeg", "image/webp"].includes(f.type),
    )
  )
    return message.warning("最多 8 张，每张 JPG、PNG 或 WebP 不超过 5 MB");
  reading.value = true;
  try {
    for (const file of files) {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      if (v.images.reduce((sum, a) => sum + a.length, data.length) > 23000000)
        return message.warning("照片合计请控制在 16 MB 以内");
      v.images.push(data);
    }
  } catch {
    message.error("照片读取失败");
  } finally {
    reading.value = false;
  }
}
async function submit() {
  if (busy.value || reading.value) return;
  busy.value = true;
  try {
    if (book.me?.admin) {
      const data = { ...person, password: person.password || undefined };
      if (props.user) await api.put("/users/" + props.user.id, data);
      else await api.post("/users", data);
    } else if (props.mode === "编辑地点")
      await api.put("/places/" + p.id, { ...p, visits: undefined });
    else if (props.visit) await api.put("/visits/" + props.visit.id, v);
    else
      await api.post("/visits", {
        ...v,
        placeId: existing.value?.id,
        place: existing.value ? undefined : p,
      });
    message.success({ key: "saved", content: "保存成功" });
    emit("saved");
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <a-modal
    open
    :title="mode"
    :footer="null"
    :width="570"
    :maskClosable="false"
    @cancel="emit('close')"
  >
    <form class="editor" @submit.prevent="submit">
      <template v-if="book.me?.admin">
        <label
          >用户名<input
            required
            v-model.trim="person.username"
            pattern="[A-Za-z0-9_.\-]{2,40}"
            title="2 至 40 位字母、数字、点、短横线或下划线"
        /></label>
        <label
          >昵称<input required v-model.trim="person.nickname" maxlength="40"
        /></label>
        <label
          >{{ user ? "重置密码（留空不变）" : "密码"
          }}<input
            type="password"
            :required="!user"
            minlength="8"
            autocomplete="new-password"
            placeholder="至少 8 位，最多 72 字节"
            v-model="person.password"
        /></label>
        <label
          ><input type="checkbox" v-model="person.active" /> 启用账号</label
        >
      </template>
      <template v-else>
        <div v-if="existing && mode !== '编辑地点'" class="notice">
          {{ existing.name }} · {{ existing.address }}
          <button type="button" v-if="!place" @click="existing = undefined">
            更换地点
          </button>
        </div>
        <template v-else>
          <div class="pair">
            <button
              type="button"
              v-for="k in ['吃喝', '玩乐'] as const"
              :class="{ soft: p.kind === k }"
              @click="
                p.kind = k;
                p.category = '';
              "
            >
              {{ k }}
            </button>
          </div>
          <div class="pair">
            <label
              >地点名称<input
                required
                v-model.trim="p.name"
                maxlength="100"
                placeholder="输入名称或查找去过的地方"
            /></label>
            <label
              >分类<select required v-model="p.category">
                <option value="">请选择</option>
                <option v-for="c in categories[p.kind]">{{ c }}</option>
              </select></label
            >
          </div>
          <div v-if="!place && matches.length">
            <small>去过的地方 · 点击直接添加到访</small
            ><button
              v-for="a in matches"
              type="button"
              class="row"
              @click="existing = a"
            >
              {{ a.name }} · {{ a.address }}
            </button>
          </div>
          <MapView :pick="p" @update="Object.assign(p, $event)" />
          <div class="pair">
            <label
              >经度<input
                type="number"
                step="any"
                min="-180"
                max="180"
                required
                v-model.number="p.lng" /></label
            ><label
              >纬度<input
                type="number"
                step="any"
                min="-90"
                max="90"
                required
                v-model.number="p.lat"
            /></label>
          </div>
          <label
            >详细地址<input
              required
              v-model.trim="p.address"
              maxlength="300"
              placeholder="核对地图选点或填写地址"
          /></label>
        </template>
        <template v-if="mode !== '编辑地点'">
          <label
            >到访时间<input required type="datetime-local" v-model="v.visited"
          /></label>
          <div>
            体验评分　<a-rate v-model:value="v.rating" :allow-clear="false" />
          </div>
          <label
            >随手记 <small>选填</small
            ><textarea
              rows="3"
              maxlength="3000"
              v-model="v.remark"
              placeholder="今天有什么值得记住的？"
            ></textarea>
          </label>
          <div class="line">
            <a-image-preview-group
              ><div class="thumb" v-for="(src, i) in v.images">
                <a-image :src="src" :width="70" :height="70" /><button
                  type="button"
                  aria-label="移除照片"
                  @click="v.images.splice(i, 1)"
                >
                  <X :size="14" />
                </button></div
            ></a-image-preview-group>
            <label class="upload" v-if="v.images.length < 8"
              ><Camera />{{ reading ? "读取中" : "加照片"
              }}<input
                hidden
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp"
                :disabled="reading"
                @change="upload"
            /></label>
          </div>
        </template>
      </template>
      <button class="primary" :disabled="busy || reading">
        {{ busy ? "保存中…" : "确认保存" }}
      </button>
    </form>
  </a-modal>
</template>
