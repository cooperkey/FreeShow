import fs from "fs"
import os from "os"
import path from "path"
import { describe, expect, it } from "vitest"
import { DEFAULT_OFFLINE_BIBLE_ID, DEFAULT_OFFLINE_BIBLE_NAME, loadBundledScripture, loadSqliteBible, resolveBundledBiblePath } from "./bundledBible"

describe("bundledBible", () => {
    const repoDbPath = path.resolve(process.cwd(), "assets/bibles/rtpv05.db")

    it("loads rtpv05.db with 66 books and expected verse content", () => {
        const bible = loadSqliteBible(repoDbPath)
        expect(bible.name).toBe(DEFAULT_OFFLINE_BIBLE_NAME)
        expect(bible.books).toHaveLength(66)
        expect(bible.books[0].name).toBe("Genesis")
        expect(bible.books[0].chapters[0].verses[0].text).toMatch(/^Nang pasimula ay nilikha ng Diyos/)

        const revelation = bible.books[65]
        expect(revelation.name).toBe("Revelation")
        expect(revelation.chapters.length).toBeGreaterThan(0)
        expect(revelation.chapters[0].verses.length).toBeGreaterThan(0)
    })

    it("prefers resourcesPath/bibles over appPath/assets/bibles and returns null when missing", () => {
        const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "bundled-bible-"))
        try {
            const appAssetsDir = path.join(tmpRoot, "app", "assets", "bibles")
            const resourcesDir = path.join(tmpRoot, "resources", "bibles")
            fs.mkdirSync(appAssetsDir, { recursive: true })
            fs.mkdirSync(resourcesDir, { recursive: true })

            const appFile = path.join(appAssetsDir, "test.db")
            const resFile = path.join(resourcesDir, "test.db")
            fs.writeFileSync(appFile, "")
            fs.writeFileSync(resFile, "")

            expect(resolveBundledBiblePath("test.db", path.join(tmpRoot, "app"), path.join(tmpRoot, "resources"))).toBe(resFile)
            expect(resolveBundledBiblePath("test.db", path.join(tmpRoot, "app"))).toBe(appFile)
            expect(resolveBundledBiblePath("missing.db", path.join(tmpRoot, "app"), path.join(tmpRoot, "resources"))).toBeNull()
        } finally {
            fs.rmSync(tmpRoot, { recursive: true, force: true })
        }
    })

    it("matches default bible by id or name and returns null for unknown ids", () => {
        const byId = loadBundledScripture({ id: DEFAULT_OFFLINE_BIBLE_ID, name: "" }, process.cwd())
        expect(byId?.id).toBe(DEFAULT_OFFLINE_BIBLE_ID)
        expect((byId?.content?.[1] as any)?.books).toHaveLength(66)

        const byName = loadBundledScripture({ id: "custom", name: DEFAULT_OFFLINE_BIBLE_NAME }, process.cwd())
        expect(byName?.id).toBe("custom")
        expect((byName?.content?.[1] as any)?.name).toBe(DEFAULT_OFFLINE_BIBLE_NAME)

        expect(loadBundledScripture({ id: "other", name: "KJV" }, process.cwd())).toBeNull()
    })
})
