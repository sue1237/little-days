import { createApp } from "vue";
import { createRouter, createWebHashHistory } from "vue-router";
import { createPinia } from "pinia";
import { Modal, Rate, Image, Spin, ConfigProvider } from "ant-design-vue";
import App from "./App.vue";
import "./style.css";
const router = createRouter({
  history: createWebHashHistory(),
  routes: ["/", "/food", "/fun", "/map"].map((path) => ({
    path,
    component: { render: () => null },
  })),
});
createApp(App)
  .use(router)
  .use(createPinia())
  .use(Modal)
  .use(Rate)
  .use(Image)
  .use(Spin)
  .use(ConfigProvider)
  .mount("#app");
