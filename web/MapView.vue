<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch } from "vue";
import { loadMap } from "./amap";
import type { Point, Place } from "./model";
import { message } from "ant-design-vue";
const props = defineProps<{ points?: Place[]; pick?: Point }>();
const emit = defineEmits<{ select: [p: Place]; update: [p: Point] }>();
const box = ref<HTMLElement>(),
  error = ref(""),
  results = ref<any[]>([]),
  ready = ref(false);
let A: any,
  map: any,
  marker: any,
  dead = false,
  sequence = 0;
function draw() {
  if (!map || props.pick) return;
  map.clearMap();
  for (const p of props.points || []) {
    const m = new A.Marker({
      position: [p.lng, p.lat],
      content:
        '<div class="pin ' +
        (p.kind === "吃喝" ? "orange" : "") +
        '">' +
        (p.kind === "吃喝" ? "吃" : "玩") +
        "</div>",
      offset: new A.Pixel(-18, -36),
    });
    m.on("click", () => emit("select", p));
    map.add(m);
  }
  if (props.points?.length)
    map.setFitView(undefined, true, [60, 60, 60, 60], 16);
}
function choose(pos: any, poi?: any) {
  if (!props.pick || dead) return;
  const lng = pos.getLng(),
    lat = pos.getLat(),
    n = ++sequence;
  results.value = [];
  if (!marker) {
    marker = new A.Marker({ position: pos, draggable: true });
    marker.on("dragend", (e: any) => choose(e.lnglat));
    map.add(marker);
  } else marker.setPosition(pos);
  if (poi) map.setZoomAndCenter(16, pos);
  emit("update", {
    lng,
    lat,
    address: poi
      ? [poi.pname, poi.cityname, poi.adname, poi.address]
          .filter(Boolean)
          .join("")
      : "",
    name: poi?.name || props.pick.name,
  });
  new A.Geocoder().getAddress(pos, (status: string, r: any) => {
    if (dead || sequence !== n || !props.pick) return;
    if (status === "complete" && r.regeocode)
      emit("update", {
        ...props.pick,
        lng,
        lat,
        address: r.regeocode.formattedAddress,
      });
    else message.warning("请核对并补充详细地址");
  });
}
function search() {
  if (!props.pick?.name.trim()) return message.info("请先输入地点名");
  new A.PlaceSearch({ pageSize: 5 }).search(
    props.pick.name,
    (s: string, r: any) => {
      results.value = r.poiList?.pois || [];
      if (!results.value.length)
        message.info("未找到地点，试试加上城市名或点击地图");
    },
  );
}
watch(() => props.points, draw);
onMounted(async () => {
  try {
    A = await loadMap();
    if (dead) return;
    const p = props.pick;
    map = new A.Map(box.value, { zoom: 12, resizeEnable: true });
    if (p) {
      map.on("click", (e: any) => choose(e.lnglat));
      if (p.lng != null && p.lat != null) {
        const pos = [p.lng, p.lat];
        map.setZoomAndCenter(16, pos);
        marker = new A.Marker({ position: pos, draggable: true });
        marker.on("dragend", (e: any) => choose(e.lnglat));
        map.add(marker);
      }
    } else draw();
    map.on("error", () => (error.value = "地图服务不可用，请检查密钥"));
    ready.value = true;
  } catch (e) {
    error.value = (e as Error).message;
  }
});
onUnmounted(() => {
  dead = true;
  map?.destroy();
});
</script>
<template>
  <div class="geo">
    <div v-if="pick && ready">
      <button type="button" class="soft" @click="search">
        在地图搜索「{{ pick.name || "地点名" }}」
      </button>
      点击地图或拖动图钉选点
    </div>
    <button
      type="button"
      class="row"
      v-for="r in results"
      :key="r.id"
      @click="choose(r.location, r)"
    >
      {{ r.name }} · {{ r.adname }}{{ r.address }}
    </button>
    <div ref="box" class="map" v-show="!error"></div>
    <div class="notice" v-if="error">
      {{ error }} ·
      {{ pick ? "请手动填写 GCJ-02 经纬度与地址" : "请联系管理员配置地图服务" }}
    </div>
    <small v-else-if="!ready">正在打开地图…</small>
  </div>
</template>
