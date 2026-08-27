export type DetectedEncoding = "UTF-8" | "UTF-8-BOM" | "EUC-KR"

export interface DecodedText {
  text: string
  encoding: DetectedEncoding
}

const UTF8_BOM = [0xef, 0xbb, 0xbf]

function hasUtf8Bom(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === UTF8_BOM[0] && bytes[1] === UTF8_BOM[1] && bytes[2] === UTF8_BOM[2]
}

/**
 * PRODUCT_SPEC.md 6.1: UTF-8, UTF-8 BOM, EUC-KR·CP949 CSV를 지원한다.
 * BOM이 있으면 UTF-8로 확정한다. 없으면 엄격한(fatal) UTF-8 디코딩을 시도해 성공하면 UTF-8,
 * 실패(잘못된 바이트 시퀀스)하면 EUC-KR(브라우저·Node 모두 windows-949 별칭으로 지원)로 재시도한다.
 */
export function detectAndDecodeText(buffer: ArrayBuffer | Uint8Array): DecodedText {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)

  if (hasUtf8Bom(bytes)) {
    const text = new TextDecoder("utf-8").decode(bytes.subarray(3))
    return { text, encoding: "UTF-8-BOM" }
  }

  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
    return { text, encoding: "UTF-8" }
  } catch {
    const text = new TextDecoder("euc-kr").decode(bytes)
    return { text, encoding: "EUC-KR" }
  }
}
