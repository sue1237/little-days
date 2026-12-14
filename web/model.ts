import axios from "axios";
import { defineStore } from "pinia";
import { message } from "ant-design-vue";
export interface User {
  id: number;
  username: string;
  nickname: string;
  admin: boolean;
  active: boolean;
  created: string;
  last_login: string;
}
export interface Visit {
  id: number;
  visited: string;
  remark: string;
  rating: number;
  images: string[];
}
export interface Point {
  lng: number | null;
  lat: number | null;
  address: string;
  name: string;
}
export interface Place extends Point {
  id: number;
  kind: "吃喝" | "玩乐";
  category: string;
  total: number;
  score: number;
  visits: Visit[];
}
export const api = axios.create({
  baseURL: "/api",
  headers: { "X-Atlas": "1" },
});
export const useBook = defineStore("book", {
  state: () => ({
    me: null as User | null,
    places: [] as Place[],
    users: [] as User[],
    loading: true,
  }),
  actions: {
    async refresh() {
      if (this.me?.admin) this.users = (await api.get("/users")).data;
      else this.places = (await api.get("/places")).data;
    },
    async load() {
      this.loading = true;
      try {
        this.me = (await api.get("/me")).data;
        await this.refresh();
      } catch (e) {
        if (!axios.isAxiosError(e) || e.response?.status !== 401)
          message.error("连接失败，请刷新重试");
      } finally {
        this.loading = false;
      }
    },
  },
});
