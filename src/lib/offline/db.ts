import { openDB, type DBSchema, type IDBPDatabase } from "idb"

export interface QueuedMutation {
  /** 클라이언트가 생성하는 고유 ID. 서버의 sync_mutations.id와 그대로 대응해 중복적용을 막는다. */
  mutationId: string
  entityType: "appointment"
  entityId: string
  action: "updateAppointment"
  payload: {
    appointmentId: string
    status?: "SCHEDULED" | "COMPLETED" | "CANCELED" | "NO_SHOW"
    memo?: string
  }
  createdAt: string
}

interface OfflineDb extends DBSchema {
  mutations: {
    key: string
    value: QueuedMutation
    indexes: { "by-createdAt": string }
  }
}

const DB_NAME = "elbe-target-offline"
const DB_VERSION = 1

let dbPromise: Promise<IDBPDatabase<OfflineDb>> | null = null

/** PRODUCT_SPEC.md 2.3·15.3: 오프라인 변경 대기열을 담는 IndexedDB. 앱을 껐다 켜도 유지된다. */
export function getOfflineDb(): Promise<IDBPDatabase<OfflineDb>> {
  if (typeof window === "undefined") {
    throw new Error("getOfflineDb는 브라우저에서만 호출할 수 있습니다.")
  }
  if (!dbPromise) {
    dbPromise = openDB<OfflineDb>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const store = db.createObjectStore("mutations", { keyPath: "mutationId" })
        store.createIndex("by-createdAt", "createdAt")
      },
    })
  }
  return dbPromise
}

/** PRODUCT_SPEC.md 16: 로그아웃 시 민감 캐시(오프라인 대기열)를 삭제한다. */
export async function clearOfflineCache(): Promise<void> {
  if (typeof window === "undefined") return
  const db = await getOfflineDb()
  db.close()
  dbPromise = null
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME)
    req.onsuccess = () => resolve()
    req.onerror = () => resolve()
    req.onblocked = () => resolve()
  })
}
