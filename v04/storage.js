/**
 * MY ATLAS 0.4 — local persistence adapter.
 * Uses a new storage key; v0.3 data is never overwritten or auto-imported.
 */
import {
  emptyAtlas, validateAtlas, exportAtlas, importAtlas
} from "./data-model.js";

export const STORAGE_KEY_V4 = "my-atlas-data-v04";

export function createLocalStorageAdapter(storage = globalThis.localStorage) {
  if (!storage) throw new Error("Local storage is unavailable");

  return {
    load() {
      const raw = storage.getItem(STORAGE_KEY_V4);
      if (!raw) return emptyAtlas();
      try {
        return validateAtlas(JSON.parse(raw));
      } catch (error) {
        throw new Error("Не удалось прочитать данные MY ATLAS 0.4. Создайте резервную копию хранилища и проверьте файл.", { cause: error });
      }
    },

    save(atlas) {
      validateAtlas(atlas);
      atlas.updatedAt = new Date().toISOString();
      storage.setItem(STORAGE_KEY_V4, JSON.stringify(atlas));
      return atlas;
    },

    export(atlas) {
      return exportAtlas(atlas);
    },

    import(jsonText) {
      const atlas = importAtlas(jsonText);
      validateAtlas(atlas);
      return this.save(atlas);
    },

    clear() {
      storage.removeItem(STORAGE_KEY_V4);
      return emptyAtlas();
    }
  };
}
