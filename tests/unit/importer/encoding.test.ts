import { describe, expect, it } from "vitest"

import { detectAndDecodeText } from "@/features/importer/encoding"

describe("detectAndDecodeText", () => {
  it("BOM 없는 UTF-8을 인식한다", () => {
    const bytes = new TextEncoder().encode("안녕,hello")
    expect(detectAndDecodeText(bytes)).toEqual({ text: "안녕,hello", encoding: "UTF-8" })
  })

  it("UTF-8 BOM을 인식하고 BOM을 제거한다", () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf])
    const body = new TextEncoder().encode("안녕,hello")
    const bytes = new Uint8Array([...bom, ...body])
    expect(detectAndDecodeText(bytes)).toEqual({ text: "안녕,hello", encoding: "UTF-8-BOM" })
  })

  it("EUC-KR(CP949) 바이트를 UTF-8로 잘못 해석하지 않고 EUC-KR로 디코딩한다", () => {
    // EUC-KR로 인코딩된 "한글,hello"의 실제 바이트 시퀀스(잘 알려진 값).
    const bytes = new Uint8Array([
      0xc7, 0xd1, 0xb1, 0xdb, // "한글"
      0x2c, // ","
      0x68, 0x65, 0x6c, 0x6c, 0x6f, // "hello"
    ])
    expect(detectAndDecodeText(bytes)).toEqual({ text: "한글,hello", encoding: "EUC-KR" })
  })
})
