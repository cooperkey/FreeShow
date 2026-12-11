import fs from "fs"
import os from "os"
import path from "path"
import { describe, expect, it } from "vitest"
import { collectPowerpointFilesFromFolder, filterAndSortPowerpointFiles } from "./pptFolder"

describe("pptFolder", () => {
    it("filters temporary lock files, dotfiles, and non-PowerPoint entries and sorts naturally", () => {
        const entries = [".DS_Store", "~$1. Opening.pptx", "notes.txt", "10. Closing.pptx", "2. Worship.PPTX", "1. Opening.pptx", "3. Sermon.ppt"]
        expect(filterAndSortPowerpointFiles(entries)).toEqual(["1. Opening.pptx", "2. Worship.PPTX", "3. Sermon.ppt", "10. Closing.pptx"])
    })

    it("collects only top-level PowerPoint files from a folder on disk", () => {
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "freeshow-ppt-folder-"))
        try {
            fs.writeFileSync(path.join(tmpDir, "10. Ending.pptx"), "x")
            fs.writeFileSync(path.join(tmpDir, "2. Middle.pptx"), "x")
            fs.writeFileSync(path.join(tmpDir, "~$2. Middle.pptx"), "lock")
            fs.writeFileSync(path.join(tmpDir, "readme.md"), "ignore")
            fs.mkdirSync(path.join(tmpDir, "nested.pptx"))

            const result = collectPowerpointFilesFromFolder(tmpDir)
            expect(result).toEqual([path.join(tmpDir, "2. Middle.pptx"), path.join(tmpDir, "10. Ending.pptx")])
        } finally {
            fs.rmSync(tmpDir, { recursive: true, force: true })
        }
    })
})
