import fs from "fs"
import path from "path"

export function filterAndSortPowerpointFiles(entries: string[], allowedExtensions = ["pptx", "ppt"]): string[] {
    const allowed = new Set(allowedExtensions.map((ext) => ext.replace(/^\./, "").toLowerCase()).filter(Boolean))

    return entries
        .filter((name) => {
            if (!name || name.startsWith(".") || name.startsWith("~$")) return false
            const dotIndex = name.lastIndexOf(".")
            if (dotIndex <= 0) return false
            return allowed.has(name.slice(dotIndex + 1).toLowerCase())
        })
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }))
}

export function collectPowerpointFilesFromFolder(folderPath: string, allowedExtensions = ["pptx", "ppt"]): string[] {
    if (!folderPath) return []

    try {
        const entries = fs.readdirSync(folderPath, { withFileTypes: true })
        const fileNames = entries.filter((entry) => entry.isFile()).map((entry) => entry.name)
        return filterAndSortPowerpointFiles(fileNames, allowedExtensions).map((name) => path.join(folderPath, name))
    } catch {
        return []
    }
}
