let pending: Promise<any> | undefined;
export function loadMap() {
  if (!pending)
    pending = fetch("/api/map-config")
      .then((r) => r.json())
      .then(
        ({ key, proxy }) =>
          new Promise((resolve, reject) => {
            if (!key) return reject(Error("未配置高德地图"));
            const w = window as any;
            if (proxy)
              w._AMapSecurityConfig = {
                serviceHost: location.origin + "/_AMapService",
              };
            const script = document.createElement("script");
            const fail = () => reject(Error("高德地图加载失败"));
            const timer = setTimeout(fail, 12000);
            w.initLittleDays = () => {
              clearTimeout(timer);
              resolve(w.AMap);
            };
            script.onerror = fail;
            script.src =
              "https://webapi.amap.com/maps?v=2.0&key=" +
              encodeURIComponent(key) +
              "&plugin=AMap.PlaceSearch,AMap.Geocoder&callback=initLittleDays";
            document.head.append(script);
          }),
      );
  return pending.catch((err) => {
    pending = undefined;
    throw err;
  });
}
