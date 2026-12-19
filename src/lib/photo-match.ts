/**
 * Bulk product pictures: match photo file names to items by barcode, SKU or name.
 * "6201234567890.jpg" → barcode, "SKU-44.png" → SKU, "coca cola 500ml.jpg" → name.
 */
export type MatchItem = { id: string; name: string; barcode?: string; sku?: string; image?: string };
export type PhotoMatch = { file: string; itemId?: string; itemName?: string; by?: "barcode" | "sku" | "name"; replaces?: boolean; reason?: string };

export const fileStem = (file: string) => file.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/\s*\(\d+\)$/, "").trim();
export const nameKey = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[_\-.]+/g, " ").replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
const codeKey = (s: string) => s.toLowerCase().replace(/[\s_\-]/g, "");

export function matchPhotos(files: string[], items: MatchItem[]): PhotoMatch[] {
  const byCode = new Map<string, MatchItem[]>();
  const bySku = new Map<string, MatchItem[]>();
  const byName = new Map<string, MatchItem[]>();
  const add = (m: Map<string, MatchItem[]>, k: string | undefined, it: MatchItem) => { if (!k) return; const a = m.get(k); if (a) a.push(it); else m.set(k, [it]); };
  for (const it of items) {
    add(byCode, it.barcode ? codeKey(it.barcode) : undefined, it);
    add(bySku, it.sku ? codeKey(it.sku) : undefined, it);
    add(byName, nameKey(it.name) || undefined, it);
  }
  const used = new Set<string>();
  return files.map((file) => {
    const stem = fileStem(file);
    const tries: [PhotoMatch["by"], MatchItem[] | undefined][] = [["barcode", byCode.get(codeKey(stem))], ["sku", bySku.get(codeKey(stem))], ["name", byName.get(nameKey(stem))]];
    for (const [by, hits] of tries) {
      if (!hits?.length) continue;
      if (hits.length > 1) return { file, reason: `${hits.length} items share this ${by}` };
      const it = hits[0];
      if (used.has(it.id)) return { file, reason: `Another photo already matched ${it.name}` };
      used.add(it.id);
      return { file, itemId: it.id, itemName: it.name, by, replaces: !!it.image };
    }
    return { file, reason: "No item with this barcode, SKU or name" };
  });
}
