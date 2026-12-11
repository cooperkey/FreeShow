import { describe, expect, it } from "vitest"
import { getPowerPointScale } from "./powerpointScale"

describe("getPowerPointScale", () => {
    it("scales 16:9 presentations uniformly", () => {
        expect(getPowerPointScale({ width: 1280, height: 720 })).toEqual({ x: 1.5, y: 1.5, factor: 1.5 })
    })

    it("keeps factor equal to horizontal scale so 4:3 and 16:10 presentations stay undistorted on virtual canvas", () => {
        const scale43 = getPowerPointScale({ width: 960, height: 720 })
        expect(scale43).toEqual({ x: 2, y: 1.5, factor: 2 })

        const scale1610 = getPowerPointScale({ width: 960, height: 600 })
        expect(scale1610).toEqual({ x: 2, y: 1.8, factor: 2 })
    })

    it("falls back to identity scale for missing or zero dimensions", () => {
        expect(getPowerPointScale(undefined)).toEqual({ x: 1, y: 1, factor: 1 })
        expect(getPowerPointScale({ width: 0, height: 0 })).toEqual({ x: 1, y: 1, factor: 1 })
    })

    it("preserves a 1:1 square shape after percentageStylePos conversion on a 4:3 slide canvas", () => {
        // 4:3 PPTX slide (960x720) with a 100x100 square shape
        const slideSize = { width: 960, height: 720 }
        const scale = getPowerPointScale(slideSize)

        // Stored item coordinates (1920x1080 normalized)
        const storedWidth = 100 * scale.x // 200
        const storedHeight = 100 * scale.y // 150

        // Rendered coordinates after percentageStylePos maps 1920x1080 -> 1920 x (1920 / (960/720)) = 1920x1440
        const targetCanvasHeight = 1920 / (slideSize.width / slideSize.height)
        const renderedWidth = 1920 * (storedWidth / 1920)
        const renderedHeight = targetCanvasHeight * (storedHeight / 1080)

        expect(renderedWidth).toBe(200)
        expect(renderedHeight).toBe(200)
    })
})
