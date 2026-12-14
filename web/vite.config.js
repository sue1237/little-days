import vue from "@vitejs/plugin-vue";
export default {
  plugins: [vue()],
  server: {
    proxy: {
      "/_AMapService": "http://127.0.0.1:3000",
      "/api": "http://127.0.0.1:3000",
    },
  },
};
