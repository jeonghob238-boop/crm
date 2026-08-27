import { getOfflineDb, type QueuedMutation } from "./db"

export async function enqueueMutation(mutation: QueuedMutation): Promise<void> {
  const db = await getOfflineDb()
  await db.put("mutations", mutation)
}

export async function listPendingMutations(): Promise<QueuedMutation[]> {
  const db = await getOfflineDb()
  return db.getAllFromIndex("mutations", "by-createdAt")
}

export async function removeMutation(mutationId: string): Promise<void> {
  const db = await getOfflineDb()
  await db.delete("mutations", mutationId)
}

export async function countPendingMutations(): Promise<number> {
  const db = await getOfflineDb()
  return db.count("mutations")
}
