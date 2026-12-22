import Database from "better-sqlite3"
import fs from "fs"
import path from "path"
import type { Bible } from "json-bible/lib/Bible"

export const DEFAULT_OFFLINE_BIBLE_ID = "rtpv05"
export const DEFAULT_OFFLINE_BIBLE_NAME = "Magandang Balita Biblia, 2005"
export const DEFAULT_OFFLINE_BIBLE_FILE = "rtpv05.db"

// Standard 66-book English names so json-bible reference lookup (e.g. "John 3:16") works offline
const BOOK_NAMES: Record<number, string> = {
    1: "Genesis",
    2: "Exodus",
    3: "Leviticus",
    4: "Numbers",
    5: "Deuteronomy",
    6: "Joshua",
    7: "Judges",
    8: "Ruth",
    9: "1 Samuel",
    10: "2 Samuel",
    11: "1 Kings",
    12: "2 Kings",
    13: "1 Chronicles",
    14: "2 Chronicles",
    15: "Ezra",
    16: "Nehemiah",
    17: "Esther",
    18: "Job",
    19: "Psalm",
    20: "Proverbs",
    21: "Ecclesiastes",
    22: "Song of Solomon",
    23: "Isaiah",
    24: "Jeremiah",
    25: "Lamentations",
    26: "Ezekiel",
    27: "Daniel",
    28: "Hosea",
    29: "Joel",
    30: "Amos",
    31: "Obadiah",
    32: "Jonah",
    33: "Micah",
    34: "Nahum",
    35: "Habakkuk",
    36: "Zephaniah",
    37: "Haggai",
    38: "Zechariah",
    39: "Malachi",
    40: "Matthew",
    41: "Mark",
    42: "Luke",
    43: "John",
    44: "Acts",
    45: "Romans",
    46: "1 Corinthians",
    47: "2 Corinthians",
    48: "Galatians",
    49: "Ephesians",
    50: "Philippians",
    51: "Colossians",
    52: "1 Thessalonians",
    53: "2 Thessalonians",
    54: "1 Timothy",
    55: "2 Timothy",
    56: "Titus",
    57: "Philemon",
    58: "Hebrews",
    59: "James",
    60: "1 Peter",
    61: "2 Peter",
    62: "1 John",
    63: "2 John",
    64: "3 John",
    65: "Jude",
    66: "Revelation"
}

const sqliteBibleCache = new Map<string, Bible>()

/** Return the first existing bundled Bible path across packaged resources and local dev assets. */
export function resolveBundledBiblePath(fileName: string, appPath: string, resourcesPath?: string): string | null {
    const candidates = [resourcesPath ? path.join(resourcesPath, "bibles", fileName) : "", path.join(appPath, "assets", "bibles", fileName)].filter(Boolean)
    return candidates.find((candidate) => fs.existsSync(candidate)) || null
}

/** Parse a bundled SQLite Bible database into FreeShow's Bible JSON shape and cache it. */
export function loadSqliteBible(dbPath: string): Bible {
    const cached = sqliteBibleCache.get(dbPath)
    if (cached) return cached

    const db = new Database(dbPath, { readonly: true })
    try {
        const metaRows = db.prepare("SELECT key, value FROM meta").all() as { key: string; value: string }[]
        const meta: Record<string, string> = {}
        for (const row of metaRows) meta[row.key] = row.value

        const verseRows = db.prepare("SELECT book, chapter, verse_start, text FROM verses ORDER BY book, chapter, verse_start").all() as {
            book: number
            chapter: number
            verse_start: number
            text: string
        }[]

        const books: Bible["books"] = []
        let currentBook: Bible["books"][number] | null = null
        let currentChapter: Bible["books"][number]["chapters"][number] | null = null

        for (const row of verseRows) {
            if (!currentBook || currentBook.number !== row.book) {
                currentBook = { number: row.book, name: BOOK_NAMES[row.book] || `Book ${row.book}`, chapters: [] }
                books.push(currentBook)
                currentChapter = null
            }
            if (!currentChapter || currentChapter.number !== row.chapter) {
                currentChapter = { number: row.chapter, verses: [] }
                currentBook.chapters.push(currentChapter)
            }
            currentChapter.verses.push({ number: row.verse_start, text: row.text })
        }

        const bible: Bible = {
            name: meta.name || DEFAULT_OFFLINE_BIBLE_NAME,
            metadata: {
                copyright: meta.copyright || "",
                ...(meta.language ? { language: meta.language } : {})
            },
            books
        }

        sqliteBibleCache.set(dbPath, bible)
        return bible
    } finally {
        db.close()
    }
}

/** Load the bundled default offline Bible when requested by id or name. */
export function loadBundledScripture(msg: { id: string; name: string }, appPath: string, resourcesPath?: string) {
    const isDefaultMatch = msg.id === DEFAULT_OFFLINE_BIBLE_ID || msg.name?.toLowerCase() === DEFAULT_OFFLINE_BIBLE_NAME.toLowerCase()
    if (!isDefaultMatch) return null

    const dbPath = resolveBundledBiblePath(DEFAULT_OFFLINE_BIBLE_FILE, appPath, resourcesPath)
    if (!dbPath) return null

    return { id: msg.id, content: [msg.id, loadSqliteBible(dbPath)] as [string, Bible] }
}
