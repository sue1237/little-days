import sharp from "sharp";
import { mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
const dir = process.env.UPLOAD_DIR || "data/images";
export const photos = {
  async save(data: string) {
    const input = Buffer.from(data.split(",")[1] || "", "base64");
    const source = sharp(input, { limitInputPixels: 40000000 });
    let output;
    try {
      if (
        input.length > 5242880 ||
        !["jpeg", "webp", "png"].includes((await source.metadata()).format)
      )
        throw Error();
      output = await source
        .rotate()
        .resize({
          width: 2000,
          height: 2000,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp()
        .toBuffer();
    } catch {
      throw Object.assign(Error("请上传不超过 5 MB 的 JPG、PNG 或 WebP 图片"), {
        status: 422,
      });
    }
    await mkdir(dir, { recursive: true });
    const key = crypto.randomUUID() + ".webp";
    await writeFile(join(dir, key), output);
    return key;
  },
  read: (key: string) => readFile(join(dir, key)),
  remove: (keys: string[]) =>
    Promise.all(
      keys.map((key) =>
        rm(join(dir, key), { force: true }).catch(() =>
          console.warn("清理图片失败", key),
        ),
      ),
    ),
};
