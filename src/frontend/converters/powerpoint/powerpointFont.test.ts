import { describe, expect, it } from "vitest"
import { parsePowerPointFont, resolveTextOutline } from "./powerpointFont"

const mockResolveColor = (fill: any[]): string | null => {
    const srgb = fill.find((n) => n?.["a:srgbClr"] || n?.srgbClr)
    const val = srgb?.[":@"]?.val
    return val ? `#${val}` : null
}

const mockEmuToPixels = (emu: number | string) => Number(emu || 0) / 9525

describe("parsePowerPointFont", () => {
    it("preserves Arial Black weight 900 and dual font family stack", () => {
        const font = parsePowerPointFont("Arial Black")
        expect(font.fontWeight).toBe("900")
        expect(font.baseFamily).toBe("Arial")
        expect(font.fontFamily).toBe('"Arial Black", "Arial", Calibri')
    })

    it("parses compound weights before shorter tokens", () => {
        expect(parsePowerPointFont("Montserrat ExtraBold")).toMatchObject({
            fontWeight: "800",
            baseFamily: "Montserrat",
            fontFamily: '"Montserrat ExtraBold", "Montserrat", Calibri'
        })
        expect(parsePowerPointFont("Poppins SemiBold")).toMatchObject({
            fontWeight: "600",
            baseFamily: "Poppins"
        })
        expect(parsePowerPointFont("Roboto Medium")).toMatchObject({
            fontWeight: "500",
            baseFamily: "Roboto"
        })
    })

    it("parses stretch and bold together", () => {
        expect(parsePowerPointFont("Barlow Condensed Bold")).toMatchObject({
            fontWeight: "700",
            fontStretch: "condensed",
            baseFamily: "Barlow",
            fontFamily: '"Barlow Condensed Bold", "Barlow", Calibri'
        })
    })

    it("handles plain Calibri, empty string, and double quotes cleanly", () => {
        expect(parsePowerPointFont("Calibri")).toMatchObject({
            fontWeight: "",
            baseFamily: "Calibri",
            fontFamily: '"Calibri", Calibri'
        })
        expect(parsePowerPointFont("")).toMatchObject({
            fontWeight: "",
            fontFamily: "Calibri"
        })
        expect(parsePowerPointFont('My "Custom" Font Bold')).toMatchObject({
            fontWeight: "700",
            fontFamily: '"My \\"Custom\\" Font Bold", "My \\"Custom\\" Font", Calibri'
        })
    })
})

describe("resolveTextOutline", () => {
    it("resolves direct a:ln outline", () => {
        const levels = [
            {
                attrs: {},
                children: [{ "a:ln": [{ "a:solidFill": [{ "a:srgbClr": [], ":@": { val: "FF0000" } }] }], ":@": { w: "19050" } }]
            }
        ]
        expect(resolveTextOutline(levels, mockResolveColor, [], 1, mockEmuToPixels)).toEqual({
            color: "#FF0000",
            widthPx: 2
        })
    })

    it("inherits outline color when run only overrides width", () => {
        const levels = [
            { attrs: {}, children: [{ "a:ln": [], ":@": { w: "28575" } }] },
            { attrs: {}, children: [{ "a:ln": [{ "a:solidFill": [{ "a:srgbClr": [], ":@": { val: "00FF00" } }] }], ":@": { w: "9525" } }] }
        ]
        expect(resolveTextOutline(levels, mockResolveColor, [], 1, mockEmuToPixels)).toEqual({
            color: "#00FF00",
            widthPx: 3
        })
    })

    it("stops on explicit a:noFill so inherited outlines do not bleed through", () => {
        const levels = [
            { attrs: {}, children: [{ "a:ln": [{ "a:noFill": [] }] }] },
            { attrs: {}, children: [{ "a:ln": [{ "a:solidFill": [{ "a:srgbClr": [], ":@": { val: "000000" } }] }], ":@": { w: "19050" } }] }
        ]
        expect(resolveTextOutline(levels, mockResolveColor, [], 1, mockEmuToPixels)).toBeNull()
    })

    it("resolves a14:textOutline inside a:extLst", () => {
        const levels = [
            {
                attrs: {},
                children: [
                    {
                        "a:extLst": [
                            {
                                "a:ext": [
                                    {
                                        "a14:textOutline": [{ "a14:solidFill": [{ "a:srgbClr": [], ":@": { val: "112233" } }] }],
                                        ":@": { w: "19050" }
                                    }
                                ]
                            }
                        ]
                    }
                ]
            }
        ]
        expect(resolveTextOutline(levels, mockResolveColor, [], 1, mockEmuToPixels)).toEqual({
            color: "#112233",
            widthPx: 2
        })
    })

    it("returns null when no outline is present", () => {
        expect(resolveTextOutline([{ attrs: {}, children: [] }], mockResolveColor, [], 1, mockEmuToPixels)).toBeNull()
    })
})
