import { describe, expect, it, vi } from "vitest"

const h = vi.hoisted(() => {
    const makeStore = <T>(initial: T) => {
        let value = initial
        return {
            subscribe: (fn: (v: T) => void) => {
                fn(value)
                return () => {}
            },
            set: (v: T) => (value = v)
        }
    }
    return {
        activeProject: makeStore(null),
        activeShow: makeStore(null),
        alertMessage: makeStore(""),
        categories: makeStore({}),
        dictionary: makeStore({ groups: { intro: "Intro", verse: "Verse", pre_chorus: "Pre-Chorus", chorus: "Chorus", break: "Break", tag: "Tag", bridge: "Bridge", outro: "Outro" } }),
        drawerTabsData: makeStore({}),
        groups: makeStore({}),
        projects: makeStore({}),
        shows: makeStore({}),
        showsCache: makeStore({}),
        special: makeStore({}),
        templates: makeStore({})
    }
})

vi.mock("../stores", () => h)
vi.mock("../utils/common", () => ({ newToast: vi.fn() }))
vi.mock("../utils/language", () => ({ translateText: (s: string) => s }))
vi.mock("../utils/save", () => ({ save: vi.fn() }))
vi.mock("../classes/Show", () => ({ ShowObj: class {} }))
vi.mock("../components/helpers/history", () => ({ history: vi.fn() }))
vi.mock("../components/helpers/setShow", () => ({ setQuickAccessMetadata: vi.fn() }))
vi.mock("../components/helpers/show", () => ({ checkName: (s: string) => s, getCustomMetadata: () => ({}), getLabelId: (s: string) => s }))
vi.mock("../components/helpers/shows", () => ({ _show: vi.fn() }))
vi.mock("../components/helpers/array", () => ({ clone: <T>(v: T): T => JSON.parse(JSON.stringify(v)) }))
vi.mock("../components/edit/scripts/textStyle", () => ({ getItemText: () => "", getSlideText: () => "" }))
vi.mock("../components/show/formatTextEditor", () => ({ linesToTextboxes: vi.fn() }))
vi.mock("../show/slides", () => ({ VIRTUAL_BREAK_CHAR: "\u200B" }))
vi.mock("./importHelpers", () => ({ createCategory: vi.fn(), setQuickLyrics: vi.fn(), setTempShows: vi.fn() }))
vi.mock("./txtAutoSections", () => ({ findPatterns: vi.fn() }))

import { findGroupMatch } from "./txt"

describe("findGroupMatch Tagalog/Filipino aliases", () => {
    it("matches all Tagalog group names regardless of case, brackets, colons, or numbers", () => {
        expect(findGroupMatch("Talata 1:")).toBe("verse")
        expect(findGroupMatch("Berso 2")).toBe("verse")
        expect(findGroupMatch("[Koro]")).toBe("chorus")
        expect(findGroupMatch("Pre-koro:")).toBe("pre_chorus")
        expect(findGroupMatch("Prekoro")).toBe("pre_chorus")
        expect(findGroupMatch("Tulay x2")).toBe("bridge")
        expect(findGroupMatch("Koda")).toBe("outro")
        expect(findGroupMatch("Wakas:")).toBe("outro")
        expect(findGroupMatch("Panimula")).toBe("intro")
        expect(findGroupMatch("Ulitin")).toBe("tag")
    })

    it("still matches standard English dictionary group labels", () => {
        expect(findGroupMatch("Verse 1")).toBe("verse")
        expect(findGroupMatch("[Chorus]")).toBe("chorus")
        expect(findGroupMatch("Pre-Chorus")).toBe("pre_chorus")
        expect(findGroupMatch("Unknown Header")).toBe("")
    })
})
