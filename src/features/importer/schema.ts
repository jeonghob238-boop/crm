import { z } from "zod"

/**
 * 서버 API(/api/imports/:id/batches)로 전송되는 정규화된 업체 행의 검증 스키마.
 * PRODUCT_SPEC.md 4.2: 브라우저에서 파싱·정규화한 뒤 정제된 행만 서버로 보낸다.
 */
export const normalizedBusinessRowSchema = z.object({
  sourceRowIndex: z.number().int().positive(),
  businessName: z.string().min(1),
  normalizedName: z.string().min(1),
  isNameMasked: z.boolean(),
  industryName: z.string().min(1),
  phoneRaw: z.string().nullable(),
  phoneNormalized: z.string().nullable(),
  isPhoneMasked: z.boolean(),
  addressRaw: z.string().min(1),
  addressNormalized: z.string().min(1),
  isAddressMasked: z.boolean(),
  isRoadAddress: z.boolean(),
  province: z.string().nullable(),
  city: z.string().nullable(),
  district: z.string().nullable(),
  dong: z.string().nullable(),
  openedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  openedAtSource: z.literal("PORTAL_REGISTERED_AT"),
  businessNo: z.string().nullable(),
  sourceStatus: z.string().nullable(),
})

export const importBatchRequestSchema = z.object({
  rows: z.array(normalizedBusinessRowSchema).min(1).max(500),
})

export const importAnalyzeRequestSchema = z.object({
  fileName: z.string().min(1).max(255),
  fileHash: z.string().min(1),
  totalRows: z.number().int().min(0),
})

export const importCompleteRequestSchema = z.object({
  /** 클라이언트 파싱 단계에서 필수값 누락·날짜 오류 등으로 서버에 전송되지 못한 행 수. */
  errorRows: z.number().int().min(0),
})
