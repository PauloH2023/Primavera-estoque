/**
 * ============================================================================
 * PRIMAVERA Estoque — anexos.ts (fotos e documentos das ocorrências)
 * ----------------------------------------------------------------------------
 * Os arquivos ficam no IndexedDB do navegador (cabe bem mais que o
 * armazenamento principal). Fotos são reduzidas (lado maior 1280 px, JPEG)
 * para economizar espaço. O backup .json NÃO leva as fotos: elas ficam
 * neste computador até a Fase B (servidor).
 * ============================================================================
 */
import { uid, type AnexoInfo } from "./store";

const BANCO = "primavera-anexos";
const TABELA = "arquivos";

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, erro) => {
    const r = indexedDB.open(BANCO, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(TABELA);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  });
}

async function operar<T>(modo: IDBTransactionMode, fn: (t: IDBObjectStore) => IDBRequest<T>) {
  const db = await abrir();
  return new Promise<T>((ok, erro) => {
    const req = fn(db.transaction(TABELA, modo).objectStore(TABELA));
    req.onsuccess = () => ok(req.result);
    req.onerror = () => erro(req.error);
  });
}

/** Reduz a foto para economizar espaço (outros arquivos ficam como vieram). */
async function reduzir(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/") || typeof createImageBitmap === "undefined") return file;
  try {
    const img = await createImageBitmap(file);
    const escala = Math.min(1, 1280 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * escala);
    canvas.height = Math.round(img.height * escala);
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.75));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

/** Guarda o arquivo e devolve os dados para anexar à ocorrência. */
export async function guardarAnexo(file: File): Promise<AnexoInfo> {
  if (file.size > 15 * 1024 * 1024) throw new Error(`${file.name}: arquivo maior que 15 MB.`);
  const blob = await reduzir(file);
  const id = uid();
  await operar("readwrite", (t) => t.put(blob, id));
  return { id, nome: file.name, tipo: blob.type || file.type, tamanho: blob.size };
}

export async function lerAnexo(id: string): Promise<Blob | undefined> {
  return operar<Blob | undefined>("readonly", (t) => t.get(id) as IDBRequest<Blob | undefined>);
}

export const tamanhoTexto = (b: number) =>
  b < 1024 * 1024
    ? `${Math.max(1, Math.round(b / 1024))} KB`
    : `${(b / 1024 / 1024).toFixed(1)} MB`;
