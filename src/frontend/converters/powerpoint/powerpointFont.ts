export interface ParsedPowerPointFont {
    rawTypeface: string
    baseFamily: string
    fontFamily: string
    fontWeight: string
    fontStyle: string
    fontStretch: string
}

export interface TextOutlineStyle {
    color: string
    widthPx: number
}

// Match longer compound weights/styles before shorter tokens so e.g. "ExtraBold" isn't read as "Bold".
const WEIGHT_PATTERNS: [RegExp, string][] = [
    [/\b(?:extralight|extra[- ]light|ultralight|ultra[- ]light)\b/i, "200"],
    [/\b(?:thin|hairline)\b/i, "100"],
    [/\b(?:semilight|semi[- ]light|light)\b/i, "300"],
    [/\b(?:semibold|semi[- ]bold|demibold|demi[- ]bold)\b/i, "600"],
    [/\b(?:extrabold|extra[- ]bold|ultrabold|ultra[- ]bold)\b/i, "800"],
    [/\b(?:black|heavy)\b/i, "900"],
    [/\bmedium\b/i, "500"],
    [/\bbold\b/i, "700"]
]

const SUBFAMILY_STRIP_REGEX =
    /\b(?:extralight|extra[- ]light|ultralight|ultra[- ]light|semilight|semi[- ]light|semibold|semi[- ]bold|demibold|demi[- ]bold|extrabold|extra[- ]bold|ultrabold|ultra[- ]bold|hairline|oblique|condensed|extended|expanded|regular|medium|normal|italic|light|heavy|black|narrow|thin|bold)\b/gi

function quoteFont(name: string): string {
    return `"${name.replace(/"/g, '\\"')}"`
}

/** Parse a PowerPoint font typeface into CSS family stack plus extracted weight, style, and stretch. */
export function parsePowerPointFont(rawTypeface: string): ParsedPowerPointFont {
    const raw = (rawTypeface || "").trim()
    if (!raw) {
        return { rawTypeface: "", baseFamily: "", fontFamily: "Calibri", fontWeight: "", fontStyle: "", fontStretch: "" }
    }

    let fontWeight = ""
    for (const [pattern, weight] of WEIGHT_PATTERNS) {
        if (pattern.test(raw)) {
            fontWeight = weight
            break
        }
    }

    const fontStyle = /\b(?:italic|oblique)\b/i.test(raw) ? "italic" : ""
    const fontStretch = /\b(?:condensed|narrow)\b/i.test(raw) ? "condensed" : /\b(?:extended|expanded)\b/i.test(raw) ? "expanded" : ""

    const baseFamily = raw.replace(SUBFAMILY_STRIP_REGEX, "").replace(/\s+/g, " ").trim()
    const fontFamily = baseFamily && baseFamily.toLowerCase() !== raw.toLowerCase() ? `${quoteFont(raw)}, ${quoteFont(baseFamily)}, Calibri` : `${quoteFont(raw)}, Calibri`

    return { rawTypeface: raw, baseFamily, fontFamily, fontWeight, fontStyle, fontStretch }
}

function getTagMatches(nodes: any[], localName: string): { attrs: Record<string, any>; children: any[] }[] {
    if (!Array.isArray(nodes)) return []
    const matches: { attrs: Record<string, any>; children: any[] }[] = []
    for (const n of nodes) {
        if (!n || typeof n !== "object") continue
        const key = Object.keys(n).find((k) => k !== ":@" && (k === localName || k.endsWith(":" + localName)))
        if (key && Array.isArray(n[key])) {
            matches.push({ attrs: n[":@"] || {}, children: n[key] })
        }
    }
    return matches
}

function getFirstTag(nodes: any[], localName: string): { attrs: Record<string, any>; children: any[] } | null {
    return getTagMatches(nodes, localName)[0] || null
}

function getOutlineNodes(children: any[]): { attrs: Record<string, any>; children: any[] }[] {
    const out: { attrs: Record<string, any>; children: any[] }[] = []
    const ln = getFirstTag(children, "ln")
    if (ln) out.push(ln)
    const directTextOutline = getFirstTag(children, "textOutline")
    if (directTextOutline) out.push(directTextOutline)

    for (const extLst of getTagMatches(children, "extLst")) {
        for (const ext of getTagMatches(extLst.children, "ext")) {
            const extOutline = getFirstTag(ext.children, "textOutline")
            if (extOutline) out.push(extOutline)
        }
    }
    return out
}

/** Resolve text outline width and color across run/paragraph property levels, handling a:noFill and a14:textOutline. */
export function resolveTextOutline(
    rLevels: { attrs: Record<string, any>; children: any[] }[],
    resolveColorFn: (fill: any[], colors: Record<string, any>[]) => string | null,
    colors: Record<string, any>[],
    scaleFactor: number,
    emuToPixelsFn: (emu: number | string) => number
): TextOutlineStyle | null {
    let widthEmu = ""
    let color = ""

    outer: for (const level of rLevels) {
        const outlineNodes = getOutlineNodes(level?.children || [])
        for (const node of outlineNodes) {
            if (getFirstTag(node.children, "noFill")) {
                break outer
            }

            if (!widthEmu && node.attrs?.w != null && node.attrs.w !== "") {
                widthEmu = String(node.attrs.w)
            }

            if (!color) {
                const solid = getFirstTag(node.children, "solidFill")?.children || []
                const grad = solid.length ? [] : getFirstTag(getFirstTag(node.children, "gradFill")?.children || [], "gsLst")?.children || []
                const firstStop = getFirstTag(grad, "gs")?.children || []
                const fill = solid.length ? solid : firstStop
                const resolved = fill.length ? resolveColorFn(fill, colors) : ""
                if (resolved) color = resolved
            }

            if (color && widthEmu) break outer
        }
    }

    if (!color) return null
    const widthPx = Math.max(1, Math.round(emuToPixelsFn(widthEmu || 9525) * scaleFactor * 100) / 100)
    return { color, widthPx }
}
