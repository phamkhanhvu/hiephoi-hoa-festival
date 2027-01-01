// Gom file gốc (RAW) theo những ảnh khách đã thả tim: so tên file, chép sang một thư mục riêng. Chạy ngay trên máy tính, không tải gì lên mạng.
const RAW = /\.(arw|cr2|cr3|crw|nef|nrw|raf|rw2|orf|dng|pef|srw|3fr|fff|iiq|x3f|raw)$/i;
const SIDE = /\.xmp$/i, JPG = /\.(jpe?g|heic|heif|png|tiff?)$/i;
const stem = (n) => String(n).replace(/\.[^.]+$/, '').trim().toLowerCase();
/** "DSC_0012-Edit (1)" → "dsc_0012": bỏ phần đuôi phần mềm chỉnh ảnh hay thêm vào. */
export function baseStem(n) {
  let s = stem(n), o;
  do { o = s; s = s.replace(/(\s*\(\d{1,3}\)|[\s_-]+(edit(ed)?|copy|final|enhanced(-nr)?|retouch(ed)?))$/, ''); } while (s !== o && s);
  return s || stem(n);
}
/** files: [{name, path, h}] trong thư mục gốc; names: tên ảnh khách chọn. Ưu tiên RAW; ảnh không có RAW thì lấy file ảnh cùng tên. */
export function matchOriginals(names, files) {
  const idx = new Map();
  for (const f of files) {
    const kind = RAW.test(f.name) ? 'raw' : SIDE.test(f.name) ? 'side' : JPG.test(f.name) ? 'jpg' : '';
    if (!kind) continue;
    // sidecar có thể là DSC_1.xmp hoặc DSC_1.ARW.xmp
    const k = kind === 'side' ? stem(f.name.replace(SIDE, '').replace(RAW, '') + '.x') : stem(f.name);
    if (!idx.has(k)) idx.set(k, { raw: [], side: [], jpg: [] });
    idx.get(k)[kind].push(f);
  }
  const copy = new Map(), missing = [];
  let raw = 0, jpg = 0;
  for (const n of names) {
    const a = idx.get(stem(n)), b = idx.get(baseStem(n));
    const hit = [a, b].find((x) => x && x.raw.length) || [a, b].find((x) => x && x.jpg.length);
    if (!hit) { missing.push(n); continue; }
    if (hit.raw.length) { raw++; for (const f of [...hit.raw, ...hit.side]) copy.set(f.path, f); }
    else { jpg++; for (const f of hit.jpg) copy.set(f.path, f); }
  }
  return { copy: [...copy.values()], missing, raw, jpg };
}
export async function listFiles(dir, skip, path = '', depth = 0, acc = []) {
  for await (const [name, h] of dir.entries()) {
    if (h.kind === 'directory') { if (depth < 5 && name !== skip) await listFiles(h, skip, `${path}${name}/`, depth + 1, acc); } else acc.push({ name, path: path + name, h });
  }
  return acc;
}
/** Chép vào thư mục con `sub`. Hai máy chụp trùng tên file thì thêm tên thư mục phía trước, không đè lên nhau. */
export async function copyAll(list, dst, sub, onStep) {
  const out = await dst.getDirectoryHandle(sub, { create: true });
  const count = new Map();
  for (const f of list) count.set(f.name.toLowerCase(), (count.get(f.name.toLowerCase()) || 0) + 1);
  let done = 0;
  const failed = [];
  for (const f of list) {
    onStep(done + failed.length + 1);
    const name = count.get(f.name.toLowerCase()) > 1 ? f.path.replace(/\//g, '_') : f.name;
    try {
      const file = await f.h.getFile(), th = await out.getFileHandle(name, { create: true });
      if ((await th.getFile()).size !== file.size) await file.stream().pipeTo(await th.createWritable());
      done++;
    } catch (e) { failed.push(f.name); if (e && e.name === 'QuotaExceededError') throw new Error('Ổ đĩa lưu đã đầy.'); }
  }
  return { done, failed };
}
