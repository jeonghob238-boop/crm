/** PRODUCT_SPEC.md 8.4 주소 품질(최대 10점): 도로명주소 5 + 시군구 추출 2 + 좌표변환 성공 3. */
export function calculateAddressScore(input: {
  isRoadAddress: boolean
  city: string | null
  geocodeStatus: "PENDING" | "SUCCESS" | "FAILED"
}): number {
  let score = 0
  if (input.isRoadAddress) score += 5
  if (input.city) score += 2
  if (input.geocodeStatus === "SUCCESS") score += 3
  return score
}
