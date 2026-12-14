import type { Request, Response } from "express";
import type { SqlValue } from "./db.ts";
import { api, check, id } from "./app.ts";
import { query, transaction } from "./db.ts";
import { photos } from "./photos.ts";
import { z } from "zod";
import categories from "../categories.json" with { type: "json" };
const place = z
  .object({
    name: z.string().trim().min(1).max(100),
    kind: z.enum(["吃喝", "玩乐"]),
    category: z.string(),
    address: z.string().trim().min(1).max(300),
    lng: z.number().min(-180).max(180),
    lat: z.number().min(-90).max(90),
  })
  .refine((p) => categories[p.kind].includes(p.category));
const visit = z.object({
  visited: z.iso.datetime({ local: true }).refine((v) => v.length === 16),
  rating: z.number().int().min(1).max(5),
  remark: z.string().max(3000).default(""),
  images: z
    .array(
      z
        .string()
        .regex(/^(data:image\/(png|jpeg|webp);base64,|\/api\/images\/\d+$)/),
    )
    .max(8)
    .default([]),
});
api.get("/places", async (req, res) => {
  res.json(
    await query(
      `select p.*,count(v.id)::int as total,round(avg(v.rating),1)::float8 as score,
 coalesce(json_agg(json_build_object('id',v.id,'visited',to_char(v.visited,'YYYY-MM-DD"T"HH24:MI'),'remark',v.remark,'rating',v.rating,
 'images',array(select '/api/images/'||i.id from visit_images i where i.visit=v.id order by position))
 order by v.visited desc,v.id desc) filter(where v.id is not null),'[]') as visits
 from places p left join visits v on v.place=p.id and v.uid=p.uid where p.uid=$1 group by p.id order by p.id desc`,
      [req.uid],
    ),
  );
});
api.get("/images/:id", async (req, res) => {
  const [row] = await query<{ path: string }>(
    "select path from visit_images i join visits v on v.id=i.visit where i.id=$1 and v.uid=$2",
    [id(req.params.id), req.uid],
  );
  check(row);
  res.type("webp").send(await photos.read(row.path));
});
const fields = (p: z.infer<typeof place>) => [
  p.name,
  p.kind,
  p.category,
  p.address,
  p.lng,
  p.lat,
];
api.put("/places/:id", async (req, res) => {
  const p = place.parse(req.body);
  check(
    (
      await query(
        "update places set name=$1,kind=$2,category=$3,address=$4,lng=$5,lat=$6 where id=$7 and uid=$8 returning id",
        [...fields(p), id(req.params.id), req.uid],
      )
    ).length,
  );
  res.json({ ok: true });
});
// 新地点、到访及图片元数据一起提交，失败时清理本次写入的文件。
async function save(req: Request, res: Response) {
  const v = visit.parse(req.body),
    uid = req.uid,
    added: string[] = [],
    removed: string[] = [];
  let result;
  try {
    result = await transaction(async (c) => {
      const run = <T extends object = { id: number }>(
        sql: string,
        args: SqlValue[],
      ) => query<T>(sql, args, c);
      let pid: number, vid: number;
      if (req.params.id) {
        vid = id(req.params.id);
        const [row] = await run<{ place: number }>(
          "update visits set visited=$1,rating=$2,remark=$3 where id=$4 and uid=$5 returning place",
          [v.visited, v.rating, v.remark, vid, uid],
        );
        check(row);
        pid = row.place;
      } else {
        if (req.body.placeId) {
          pid = id(req.body.placeId);
          check(
            (
              await run(
                "select id from places where id=$1 and uid=$2 for update",
                [pid, uid],
              )
            ).length,
          );
        } else {
          pid = (
            await run(
              "insert into places(name,kind,category,address,lng,lat,uid) values($1,$2,$3,$4,$5,$6,$7) returning id",
              [...fields(place.parse(req.body.place)), uid],
            )
          )[0].id;
        }
        vid = (
          await run(
            "insert into visits(uid,place,visited,rating,remark) values($1,$2,$3,$4,$5) returning id",
            [uid, pid, v.visited, v.rating, v.remark],
          )
        )[0].id;
      }
      const old = await run<{ id: number; path: string }>(
        "select * from visit_images where visit=$1",
        [vid],
      );
      for (const [pos, img] of v.images.entries()) {
        if (img.startsWith("/")) {
          const at = old.findIndex((i) => img === "/api/images/" + i.id);
          check(at >= 0);
          await run("update visit_images set position=$1 where id=$2", [
            pos,
            old.splice(at, 1)[0].id,
          ]);
        } else {
          const path = await photos.save(img);
          added.push(path);
          await run(
            "insert into visit_images(visit,path,position) values($1,$2,$3)",
            [vid, path, pos],
          );
        }
      }
      for (const i of old) {
        await run("delete from visit_images where id=$1", [i.id]);
        removed.push(i.path);
      }
      return { id: vid, placeId: pid };
    });
  } catch (e) {
    await photos.remove(added);
    throw e;
  }
  await photos.remove(removed);
  res.json(result);
}
api.post("/visits", save);
api.put("/visits/:id", save);
for (const table of ["places", "visits"])
  api.delete("/" + table + "/:id", async (req, res) => {
    const args = [id(req.params.id), req.uid];
    const paths = await transaction(async (c) => {
      check(
        (
          await query(
            "select id from " + table + " where id=$1 and uid=$2 for update",
            args,
            c,
          )
        ).length,
      );
      const rows = await query<{ path: string }>(
        "delete from visit_images where visit in (select id from visits where " +
          (table === "places" ? "place" : "id") +
          "=$1 and uid=$2 for update) returning path",
        args,
        c,
      );
      await query("delete from " + table + " where id=$1 and uid=$2", args, c);
      return rows.map((i) => i.path);
    });
    await photos.remove(paths);
    res.json({ ok: true });
  });
api.get("/map-config", (_, res) =>
  res.json({
    key: process.env.AMAP_KEY || "",
    proxy: Boolean(process.env.AMAP_SECURITY_CODE),
  }),
);
