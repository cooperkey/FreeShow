import { describe, expect, it } from "vitest"
import { computeCroppedStyle } from "./zoomedCropping"

describe("computeCroppedStyle", () => {
    it("returns empty string when cropping is unset or all zeros on non-16:9 containers", () => {
        expect(computeCroppedStyle(undefined, { width: 16, height: 9 }, { width: 1024, height: 768 })).toBe("")
        expect(computeCroppedStyle({ top: 0, right: 0, bottom: 0, left: 0 }, { width: 16, height: 9 }, { width: 1280, height: 800 })).toBe("")
        expect(computeCroppedStyle({ top: 0, right: 0, bottom: 0, left: 0 }, { width: 4, height: 3 }, { width: 1280, height: 720 })).toBe("")
    })

    it("uses actual container CSS pixels rather than 1920-normalized bounds when cropping is active", () => {
        // 16:9 slide inside a 1024x768 (4:3) container with 10px crop on top & bottom
        // availableWidth = 1024, availableHeight = 748, availableAR < 16/9 -> paddingTops = (748 - 1024 / (16/9)) / 2 = (748 - 576) / 2 = 86
        const css43 = computeCroppedStyle({ top: 10, bottom: 10, left: 0, right: 0 }, { width: 16, height: 9 }, { width: 1024, height: 768 }, false)
        expect(css43).toContain("margin-top: 96px;")
        expect(css43).toContain("margin-bottom: 96px;")
        expect(css43).toContain("width: calc(100% - 0px);")

        // 4:3 slide inside a 1280x720 (16:9) container with 20px left/right crop
        // availableWidth = 1240, availableHeight = 720, availableAR > 4/3 -> paddingSides = (1240 - 720 * (4/3)) / 2 = (1240 - 960) / 2 = 140
        const css720p = computeCroppedStyle({ top: 0, bottom: 0, left: 20, right: 20 }, { width: 4, height: 3 }, { width: 1280, height: 720 }, false)
        expect(css720p).toContain("margin-inline-start: 160px;")
        expect(css720p).toContain("margin-inline-end: 160px;")
        expect(css720p).toContain("width: calc(100% - 320px);")
    })

    it("applies exact crop margins and auto aspect ratio when outputResolutionAsRatio is enabled", () => {
        const css = computeCroppedStyle({ top: 12, bottom: 8, left: 5, right: 15 }, { width: 4, height: 3 }, { width: 1024, height: 768 }, true)
        expect(css).toContain("margin-top: 12px;")
        expect(css).toContain("margin-bottom: 8px;")
        expect(css).toContain("margin-inline-start: 5px;")
        expect(css).toContain("margin-inline-end: 15px;")
        expect(css).toContain("width: calc(100% - 20px);")
        expect(css).toContain("height: calc(100% - 20px);")
        expect(css).toContain("aspect-ratio: auto;")
    })
})
