import axios from "axios"
import { net } from "electron"
import type { LyricSearchResult } from "../../types/Main"

const BROWSER_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"

async function fetchWithNet(url: string, init?: RequestInit): Promise<Response> {
    if (net?.fetch) return net.fetch(url, init)
    return globalThis.fetch(url, init)
}

export function extractYouTubeVideoId(input: string): string | null {
    const trimmed = (input || "").trim()
    if (!trimmed) return null

    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : /^(?:(?:www\.|m\.|music\.)?youtube\.com|(?:www\.)?youtube-nocookie\.com|youtu\.be)\//i.test(trimmed) ? `https://${trimmed}` : ""
    if (!candidate) return null

    try {
        const parsed = new URL(candidate)
        const host = parsed.hostname.toLowerCase()
        let videoId = ""

        if (host === "youtu.be" || host === "www.youtu.be") {
            videoId = parsed.pathname.split("/").filter(Boolean)[0] || ""
        } else if (host === "youtube.com" || host === "www.youtube.com" || host === "m.youtube.com" || host === "music.youtube.com" || host === "youtube-nocookie.com" || host === "www.youtube-nocookie.com") {
            const parts = parsed.pathname.split("/").filter(Boolean)
            if (parsed.pathname === "/watch" || parsed.searchParams.has("v")) {
                videoId = parsed.searchParams.get("v") || ""
            } else if (parts.length >= 2 && ["shorts", "live", "embed", "v"].includes(parts[0].toLowerCase())) {
                videoId = parts[1]
            }
        }

        return /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : null
    } catch {
        return null
    }
}

export function cleanYouTubeSongTitle(rawTitle: string): string {
    let title = (rawTitle || "").trim()
    if (!title) return ""

    const noiseTagPattern = /\s*[\[(][^\]\)]*\b(?:official|lyric|lyrics|audio|video|music video|mv|live|worship|session|acoustic|studio|cover|karaoke|instrumental|visualizer|performance|hd|4k|uhd|cc|subtitles?|english|tagalog|filipino|version)\b[^\]\)]*[\])]/gi
    title = title.replace(noiseTagPattern, "")

    // Strip trailing "| Official Lyric Video" or "- Lyrics" noise segments
    title = title.replace(/\s*[|•/]+\s*(?:official|lyric|lyrics|audio|video|music video|live|worship|hd|4k|cc).*$/i, "")
    title = title.replace(/\s+[-–—]\s+(?:official(?:\s+(?:music|lyric|lyrics))?\s*(?:video|audio)|lyric\s*video|lyrics(?:\s*video)?|with\s+lyrics|live(?:\s+worship)?|audio)\s*$/i, "")

    // Strip unbracketed noise phrases and "by:" prefixes/suffixes while keeping title & artist
    title = title.replace(/\b(?:official\s+(?:(?:music|lyric|lyrics)\s+)?(?:video|audio)|(?:official\s+)?lyrics?\s+video|with\s+lyrics?)\b/gi, " ")
    title = title.replace(/\bby:\s*/gi, "")

    title = title
        .replace(/\s{2,}/g, " ")
        .replace(/^[\s\-–—|•/]+|[\s\-–—|•/]+$/g, "")
        .trim()

    // Strip trailing bare "lyrics" after separator cleanup
    title = title.replace(/\s+\blyrics\s*$/i, "")

    return title
        .replace(/\s{2,}/g, " ")
        .replace(/^[\s\-–—|•/]+|[\s\-–—|•/]+$/g, "")
        .trim()
}

function normalizeLyricsText(text: string): string {
    return (text || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .replace(/\bnang\b/g, "ng")
        .replace(/\s+/g, " ")
        .trim()
}

function findBalancedDivRanges(html: string, openTagRegex: RegExp): { start: number; contentStart: number; contentEnd: number; end: number }[] {
    const ranges: { start: number; contentStart: number; contentEnd: number; end: number }[] = []
    const flags = openTagRegex.flags.includes("g") ? openTagRegex.flags : `${openTagRegex.flags}g`
    const finder = new RegExp(openTagRegex.source, flags)
    let openMatch: RegExpExecArray | null = null

    while ((openMatch = finder.exec(html))) {
        if (openMatch[0].endsWith("/>")) continue
        const contentStart = openMatch.index + openMatch[0].length
        const tagRegex = /<(\/?)div\b[^>]*>/gi
        tagRegex.lastIndex = contentStart
        let depth = 1
        let tagMatch: RegExpExecArray | null = null

        while ((tagMatch = tagRegex.exec(html))) {
            const isClosing = tagMatch[1] === "/"
            const isSelfClosing = !isClosing && tagMatch[0].endsWith("/>")
            if (isSelfClosing) continue

            depth += isClosing ? -1 : 1
            if (depth === 0) {
                ranges.push({
                    start: openMatch.index,
                    contentStart,
                    contentEnd: tagMatch.index,
                    end: tagMatch.index + tagMatch[0].length
                })
                finder.lastIndex = tagMatch.index + tagMatch[0].length
                break
            }
        }
    }

    return ranges
}

function extractGeniusLyricsFromHtml(html: string): string {
    if (!html) return ""
    const containers = findBalancedDivRanges(html, /<div\b[^>]*\bdata-lyrics-container=["']true["'][^>]*>/gi)
    if (!containers.length) return ""

    const parsedBlocks = containers
        .map(({ contentStart, contentEnd }) => {
            let block = html.slice(contentStart, contentEnd)
            const excluded = findBalancedDivRanges(block, /<div\b[^>]*\bdata-exclude-from-selection=["']true["'][^>]*>/gi)
            for (let i = excluded.length - 1; i >= 0; i--) {
                block = block.slice(0, excluded[i].start) + block.slice(excluded[i].end)
            }
            block = block
                .replace(/[\r\n\t ]+/g, " ")
                .replace(/\s*<br\s*\/?>\s*/gi, "\n")
                .replace(/\s*<\/p>\s*/gi, "\n")
                .replace(/<[^>]+>/g, "")
            return decodeEntities(block)
                .split("\n")
                .map((line) => line.trim())
                .join("\n")
                .trim()
        })
        .filter(Boolean)

    return parsedBlocks
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
}

function decodeEntities(text: string): string {
    const namedEntities: Record<string, string> = {
        amp: "&",
        apos: "'",
        nbsp: " ",
        quot: '"',
        lt: "<",
        gt: ">",
        lsquo: "'",
        rsquo: "'",
        ldquo: '"',
        rdquo: '"',
        hellip: "...",
        ndash: "-",
        mdash: "-"
    }

    return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);?/gi, (full, entity: string) => {
        if (entity[0] === "#") {
            const codePoint = entity[1].toLowerCase() === "x" ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10)
            return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : full
        }

        return namedEntities[entity.toLowerCase()] || full
    })
}

export function cleanYouTubeDescriptionLyrics(description: string): string {
    if (!description) return ""
    let text = description.replace(/\r\n/g, "\n").trim()
    if (!text) return ""

    const lyricsHeaderMatch = /(?:^|\n)\s*(?:full\s+)?lyrics\s*:?\s*\n+/i.exec(text)
    if (lyricsHeaderMatch) {
        text = text.slice(lyricsHeaderMatch.index + lyricsHeaderMatch[0].length)
    }

    const lines = text.split("\n")
    const cleaned: string[] = []
    let nonEmptyCount = 0

    const footerStopRegex = /^(?:---+|_{3,}|={3,}|\*{3,}|(?:follow\s+us|connect\s+with|subscribe|support\s+(?:us|our)|stream\s+(?:now|on)|listen\s+(?:now|on)|download|chords?\s*:|credits?\s*:|copyright|ccli\b|available\s+on|provided\s+to\s+youtube|auto-generated\s+by\s+youtube|music\s+in\s+this\s+video)\b)/i
    const urlOrSocialRegex = /(?:https?:\/\/|www\.|youtu\.be\/|bit\.ly\/|linktr\.ee\/|\S+@\S+\.\S+|(?:^|\s)@[A-Za-z0-9_.-]{2,})/i
    const pureHashtagsRegex = /^\s*(?:#\S+\s*)+$/
    const timestampRegex = /^\s*(?:\[\d{1,2}:\d{2}(?::\d{2})?\]|\d{1,2}:\d{2}(?::\d{2})?\s+(?:-|–|—|\||\S))/
    const promoOrCreditRegex = /\b(?:subscribe|follow\s+us|like\s+and\s+share|hit\s+the\s+bell|turn\s+on\s+notifications|copyright|all\s+rights\s+reserved|ccli|produced\s+by|directed\s+by|mixed\s+by|mastered\s+by|arranged\s+by|composed\s+by|written\s+by|lyrics\s+by|music\s+by|vocals?\s+by|spotify|apple\s+music|itunes|deezer|amazon\s+music|tidal|patreon|gcash|paypal|donate|official\s+video|lyric\s+video|auto-generated\s+by\s+youtube|provided\s+to\s+youtube\s+by|released\s+on:)\b/i

    for (const rawLine of lines) {
        const line = rawLine.trim()
        if (!line) {
            if (cleaned.length > 0 && cleaned[cleaned.length - 1] !== "") {
                cleaned.push("")
            }
            continue
        }

        if (nonEmptyCount >= 4 && (footerStopRegex.test(line) || (pureHashtagsRegex.test(line) && line.includes(" ")))) {
            break
        }

        if (urlOrSocialRegex.test(line) || pureHashtagsRegex.test(line) || timestampRegex.test(line) || promoOrCreditRegex.test(line)) {
            continue
        }

        cleaned.push(line)
        nonEmptyCount++
    }

    while (cleaned.length > 0 && cleaned[0] === "") cleaned.shift()
    while (cleaned.length > 0 && cleaned[cleaned.length - 1] === "") cleaned.pop()

    const lyricLines = cleaned.filter(Boolean)
    const joined = cleaned.join("\n").trim()
    if (lyricLines.length < 6 || joined.length < 80) return ""

    const avgLength = lyricLines.reduce((sum, l) => sum + l.length, 0) / lyricLines.length
    if (avgLength > 120) return ""

    return joined
}

export interface RankedYouTubeCaptionTrack {
    baseUrl: string
    languageCode: string
    source: "YT (tl)" | "YT (fil)" | "YT (en)" | "YT Captions"
    isAsr: boolean
}

export function rankYouTubeCaptionTracks(tracks: any[] = []): RankedYouTubeCaptionTrack[] {
    if (!Array.isArray(tracks) || !tracks.length) return []

    const scored = tracks
        .filter((t) => typeof t?.baseUrl === "string" && t.baseUrl.length > 0 && typeof t?.languageCode === "string" && t.languageCode.length > 0)
        .map((t) => {
            const lang = String(t.languageCode).toLowerCase()
            const isAsr = t.kind === "asr"

            let source: RankedYouTubeCaptionTrack["source"] = "YT Captions"
            let langScore = 0
            if (lang === "tl" || lang.startsWith("tl-")) {
                source = "YT (tl)"
                langScore = 200
            } else if (lang === "fil" || lang.startsWith("fil-")) {
                source = "YT (fil)"
                langScore = 200
            } else if (lang === "en" || lang.startsWith("en-")) {
                source = "YT (en)"
                langScore = 190
            }

            const exactBonus = lang === "tl" || lang === "fil" || lang === "en" ? 20 : 0
            const manualBonus = isAsr ? 0 : 1000
            return {
                baseUrl: t.baseUrl as string,
                languageCode: t.languageCode as string,
                source,
                isAsr,
                score: manualBonus + langScore + exactBonus
            }
        })
        .sort((a, b) => b.score - a.score)

    const seen = new Set<string>()
    const result: RankedYouTubeCaptionTrack[] = []
    for (const item of scored) {
        const key = `${item.source}|${item.isAsr}`
        if (seen.has(key)) continue
        seen.add(key)
        result.push({
            baseUrl: item.baseUrl,
            languageCode: item.languageCode,
            source: item.source,
            isAsr: item.isAsr
        })
        if (result.length >= 3) break
    }
    return result
}

function normalizeCaptionCue(raw: string): string {
    let text = decodeEntities(decodeEntities(raw))
    text = text.replace(/<[^>]+>/g, " ")
    text = text.replace(/[♪♫]+/g, " ")
    text = text.replace(/\s+/g, " ").trim()
    if (!text) return ""
    if (/^[\[(](?:music|applause|laughter|cheering|instrumental|singing|inaudible|sound effects?)[\])]$/i.test(text)) return ""
    return text
}

export function parseYouTubeCaptionsJson3(raw: string): string {
    try {
        const parsed = JSON.parse(raw)
        if (!Array.isArray(parsed?.events)) return ""

        const lines: string[] = []
        let prevEndMs: number | null = null
        let lastLine = ""

        for (const ev of parsed.events) {
            if (!Array.isArray(ev?.segs)) continue
            const joinedSegs = ev.segs.map((s: any) => s?.utf8 || "").join("")
            const cue = normalizeCaptionCue(joinedSegs)
            if (!cue) continue

            const startMs = Number(ev.tStartMs) || 0
            const durMs = Number(ev.dDurationMs) || 2500

            if (cue === lastLine) {
                prevEndMs = Math.max(prevEndMs || 0, startMs + durMs)
                continue
            }

            if (prevEndMs !== null && startMs - prevEndMs >= 2000 && lines.length > 0 && lines[lines.length - 1] !== "") {
                lines.push("")
            }

            lines.push(cue)
            lastLine = cue
            prevEndMs = startMs + durMs
        }

        return lines
            .join("\n")
            .replace(/\n{3,}/g, "\n\n")
            .trim()
    } catch {
        return ""
    }
}

export function parseYouTubeCaptionsXml(xml: string): string {
    if (!xml || typeof xml !== "string") return ""

    const cues: { startMs: number; durMs: number; text: string }[] = []

    const pRegex = /<p\b[^>]*\bt="(\d+)"(?:[^>]*\bd="(\d+)")?[^>]*>([\s\S]*?)<\/p>/gi
    let match: RegExpExecArray | null = null
    while ((match = pRegex.exec(xml))) {
        const cue = normalizeCaptionCue(match[3])
        if (!cue) continue
        cues.push({
            startMs: Number.parseInt(match[1], 10) || 0,
            durMs: Number.parseInt(match[2] || "2500", 10) || 2500,
            text: cue
        })
    }

    if (!cues.length) {
        const textRegex = /<text\b[^>]*\bstart="([\d.]+)"(?:[^>]*\bdur="([\d.]+)")?[^>]*>([\s\S]*?)<\/text>/gi
        while ((match = textRegex.exec(xml))) {
            const cue = normalizeCaptionCue(match[3])
            if (!cue) continue
            cues.push({
                startMs: Math.round((Number.parseFloat(match[1]) || 0) * 1000),
                durMs: Math.round((Number.parseFloat(match[2] || "2.5") || 2.5) * 1000),
                text: cue
            })
        }
    }

    if (!cues.length) return ""

    const lines: string[] = []
    let prevEndMs: number | null = null
    let lastLine = ""

    for (const cue of cues) {
        if (cue.text === lastLine) {
            prevEndMs = Math.max(prevEndMs || 0, cue.startMs + cue.durMs)
            continue
        }
        if (prevEndMs !== null && cue.startMs - prevEndMs >= 2000 && lines.length > 0 && lines[lines.length - 1] !== "") {
            lines.push("")
        }
        lines.push(cue.text)
        lastLine = cue.text
        prevEndMs = cue.startMs + cue.durMs
    }

    return lines
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
}

function extractBalancedJsonObject(text: string, marker: string): any | null {
    const markerIdx = text.indexOf(marker)
    if (markerIdx < 0) return null

    const startIdx = text.indexOf("{", markerIdx + marker.length)
    if (startIdx < 0) return null

    let depth = 0
    let inString = false
    let escaped = false

    for (let i = startIdx; i < text.length; i++) {
        const ch = text[i]
        if (inString) {
            if (escaped) {
                escaped = false
            } else if (ch === "\\") {
                escaped = true
            } else if (ch === '"') {
                inString = false
            }
            continue
        }

        if (ch === '"') {
            inString = true
        } else if (ch === "{") {
            depth++
        } else if (ch === "}") {
            depth--
            if (depth === 0) {
                try {
                    return JSON.parse(text.slice(startIdx, i + 1))
                } catch {
                    return null
                }
            }
        }
    }

    return null
}

function stripLrcTimestamps(lrc: string): string {
    return (lrc || "")
        .replace(/^\s*\[\d{1,3}:\d{2}(?:\.\d{1,3})?\]\s*/gm, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
}

const lyricsSearchCache: Map<string, LyricSearchResult[]> = new Map()
export class LyricSearch {
    static search = async (artist: string, title: string): Promise<LyricSearchResult[]> => {
        const ytId = extractYouTubeVideoId(title) || extractYouTubeVideoId(artist)
        const cacheKey = ytId ? `yt:${ytId}` : artist + title
        if (lyricsSearchCache.has(cacheKey)) return lyricsSearchCache.get(cacheKey)!

        let joinedResults: LyricSearchResult[] = []
        if (ytId) {
            joinedResults = await LyricSearch.searchYouTube(ytId, title || artist)
        } else {
            const results = await Promise.all([LyricSearch.searchLRCLIB(artist, title), LyricSearch.searchGenius(artist, title), LyricSearch.searchUltimateGuitar(artist, title), LyricSearch.searchLetras(title), LyricSearch.searchHymnary(title)])
            joinedResults = results.flat()
        }

        if (joinedResults.length > 0) {
            lyricsSearchCache.set(cacheKey, joinedResults)
        }
        return joinedResults
    }

    static get(song: LyricSearchResult) {
        if (song.lyrics) return Promise.resolve(song.lyrics)
        if (song.source === "LRCLIB") return LyricSearch.getLRCLIB(song)
        if (song.source === "Genius") return LyricSearch.getGenius(song)
        else if (song.source === "Hymnary") return LyricSearch.getHymnary(song)
        else if (song.source === "Letras") return LyricSearch.getLetras(song)
        else if (song.source === "Ultimate Guitar") return LyricSearch.getUltimateGuitar(song)
        return Promise.resolve("")
    }

    // YOUTUBE
    private static fetchInnerTubePlayer = async (videoId: string, clientName: "ANDROID" | "IOS") => {
        const clientContext = clientName === "ANDROID" ? { clientName: "ANDROID", clientVersion: "20.10.38", androidSdkVersion: 34, hl: "en", gl: "US" } : { clientName: "IOS", clientVersion: "20.10.4", deviceModel: "iPhone16,2", hl: "en", gl: "US" }
        const userAgent = clientName === "ANDROID" ? "com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip" : "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X)"

        try {
            const response = await fetchWithNet("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "User-Agent": userAgent
                },
                body: JSON.stringify({
                    context: { client: clientContext },
                    videoId
                })
            })
            if (!response.ok) return null
            return await response.json()
        } catch (err) {
            console.error(`YouTube InnerTube (${clientName}) error:`, err)
            return null
        }
    }

    private static fetchWatchPagePlayer = async (videoId: string) => {
        try {
            const response = await fetchWithNet(`https://www.youtube.com/watch?v=${videoId}&hl=en`, {
                headers: {
                    "User-Agent": BROWSER_USER_AGENT,
                    "Accept-Language": "en-US,en;q=0.9",
                    Cookie: "SOCS=CAI; CONSENT=YES+"
                }
            })
            if (!response.ok) return null
            const html = await response.text()
            return extractBalancedJsonObject(html, "ytInitialPlayerResponse =") || extractBalancedJsonObject(html, "var ytInitialPlayerResponse =")
        } catch (err) {
            console.error("YouTube watch page error:", err)
            return null
        }
    }

    private static fetchOEmbed = async (videoId: string) => {
        try {
            const response = await fetchWithNet(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`, {
                headers: { "User-Agent": BROWSER_USER_AGENT }
            })
            if (!response.ok) return null
            return await response.json()
        } catch (err) {
            console.error("YouTube oEmbed error:", err)
            return null
        }
    }

    private static fetchCaptionTrackLyrics = async (baseUrl: string): Promise<string> => {
        try {
            const jsonUrl = `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}fmt=json3`
            const jsonRes = await fetchWithNet(jsonUrl, { headers: { "User-Agent": BROWSER_USER_AGENT } })
            if (jsonRes.ok) {
                const rawJson = await jsonRes.text()
                const parsedJson = parseYouTubeCaptionsJson3(rawJson)
                if (parsedJson) return parsedJson
            }

            const xmlRes = await fetchWithNet(baseUrl, { headers: { "User-Agent": BROWSER_USER_AGENT } })
            if (!xmlRes.ok) return ""
            const rawXml = await xmlRes.text()
            return parseYouTubeCaptionsXml(rawXml)
        } catch (err) {
            console.error("YouTube caption fetch error:", err)
            return ""
        }
    }

    private static searchYouTube = async (videoId: string, originalQuery: string): Promise<LyricSearchResult[]> => {
        const playerData = await LyricSearch.fetchInnerTubePlayer(videoId, "ANDROID")
        let videoDetails = playerData?.videoDetails || null
        let captionTracks: any[] = playerData?.captions?.playerCaptionsTracklistRenderer?.captionTracks || []

        if (!videoDetails?.title || !captionTracks.length) {
            const iosData = await LyricSearch.fetchInnerTubePlayer(videoId, "IOS")
            if (iosData) {
                if (!videoDetails?.title && iosData.videoDetails) videoDetails = iosData.videoDetails
                else if (videoDetails && !videoDetails.shortDescription && iosData.videoDetails?.shortDescription) {
                    videoDetails.shortDescription = iosData.videoDetails.shortDescription
                }
                if (!captionTracks.length && iosData.captions?.playerCaptionsTracklistRenderer?.captionTracks?.length) {
                    captionTracks = iosData.captions.playerCaptionsTracklistRenderer.captionTracks
                }
            }
        }

        if (!videoDetails?.title || !captionTracks.length) {
            const watchData = await LyricSearch.fetchWatchPagePlayer(videoId)
            if (watchData) {
                if (!videoDetails?.title && watchData.videoDetails) videoDetails = watchData.videoDetails
                else if (videoDetails && !videoDetails.shortDescription && watchData.videoDetails?.shortDescription) {
                    videoDetails.shortDescription = watchData.videoDetails.shortDescription
                }
                if (!captionTracks.length && watchData.captions?.playerCaptionsTracklistRenderer?.captionTracks?.length) {
                    captionTracks = watchData.captions.playerCaptionsTracklistRenderer.captionTracks
                }
            }
        }

        let rawTitle: string = videoDetails?.title || ""
        let author: string = videoDetails?.author || ""
        if (!rawTitle) {
            const oembed = await LyricSearch.fetchOEmbed(videoId)
            rawTitle = oembed?.title || ""
            author = author || oembed?.author_name || ""
        }

        const cleanTitle = cleanYouTubeSongTitle(rawTitle) || rawTitle || `YouTube (${videoId})`
        const results: LyricSearchResult[] = []

        // Tier 1: Description lyrics
        const descLyrics = cleanYouTubeDescriptionLyrics(videoDetails?.shortDescription || "")
        if (descLyrics) {
            results.push({
                source: "YT Desc",
                key: `yt-desc:${videoId}`,
                artist: author || "YouTube",
                title: cleanTitle,
                originalQuery,
                lyrics: descLyrics
            })
        }

        // Tier 2: Caption tracks
        const rankedTracks = rankYouTubeCaptionTracks(captionTracks)
        if (rankedTracks.length) {
            const fetchedCaptions = await Promise.all(
                rankedTracks.map(async (track, idx) => {
                    const text = await LyricSearch.fetchCaptionTrackLyrics(track.baseUrl)
                    return { track, idx, text }
                })
            )
            for (const item of fetchedCaptions) {
                if (!item.text) continue
                const nonEmptyLines = item.text.split("\n").filter(Boolean)
                if (nonEmptyLines.length < 4 && item.text.length < 40) continue
                results.push({
                    source: item.track.source,
                    key: `yt-cap:${videoId}:${item.track.languageCode}:${item.idx}`,
                    artist: author || "YouTube",
                    title: cleanTitle,
                    originalQuery,
                    lyrics: item.text
                })
            }
        }

        // Tier 3: Cleaned-title web lyrics fallback
        if (rawTitle) {
            let cleanAuthor = (author || "").replace(/\s*-\s*Topic$/i, "").trim()
            if (cleanAuthor && /\b(?:vevo|lyrics?|karaoke|instrumental|channel)\b/i.test(cleanAuthor)) {
                cleanAuthor = ""
            }

            const segments = cleanTitle
                .split(/\s*[-–—|]+\s*/)
                .map((s) => s.trim())
                .filter(Boolean)
            const combinedQuery = segments.join(" ") || cleanTitle
            const fullRankContext = [combinedQuery, cleanAuthor].filter(Boolean).join(" ").trim()
            const hymnaryQuery = segments[0] || combinedQuery

            const webResults = await Promise.all([LyricSearch.searchLRCLIB("", combinedQuery), LyricSearch.searchUltimateGuitar("", combinedQuery, fullRankContext), LyricSearch.searchLetras(combinedQuery), LyricSearch.searchGenius("", combinedQuery), LyricSearch.searchHymnary(hymnaryQuery)])
            const tier3Results = webResults.flat()

            if (segments.length >= 2 && tier3Results.length < 2) {
                const isSameAsAuthor = (seg: string) => {
                    if (!cleanAuthor) return false
                    const a = normalizeLyricsText(seg).replace(/\s+/g, "")
                    const b = normalizeLyricsText(cleanAuthor).replace(/\s+/g, "")
                    return Boolean(a && b && (a === b || a.includes(b) || b.includes(a)))
                }

                const fallbackSegments = [segments[0]]
                if (!isSameAsAuthor(segments[1])) {
                    fallbackSegments.push(segments[1])
                }

                const fallbackCalls = fallbackSegments.flatMap((seg) => [LyricSearch.searchUltimateGuitar("", seg, fullRankContext), LyricSearch.searchLRCLIB("", seg), LyricSearch.searchLetras(seg)])
                const fallbackResults = await Promise.all(fallbackCalls)
                tier3Results.push(...fallbackResults.flat())
            }

            const seenTier3 = new Set<string>()
            for (const item of tier3Results) {
                const dedupKey = `${item.source}:${item.key}`
                if (seenTier3.has(dedupKey)) continue
                seenTier3.add(dedupKey)
                results.push(item)
            }
        }

        return results
    }

    // LRCLIB
    private static searchLRCLIB = async (artist: string, title: string): Promise<LyricSearchResult[]> => {
        try {
            const query = artist ? `${title} ${artist}`.trim() : title.trim()
            if (!query) return []

            const url = `https://lrclib.net/api/search?q=${encodeURIComponent(query)}`
            const response = await fetchWithNet(url, {
                headers: { "User-Agent": "FreeShow (https://freeshow.app)", Accept: "application/json" }
            })
            if (!response.ok) return []

            const items = await response.json()
            if (!Array.isArray(items)) return []

            const results: LyricSearchResult[] = []
            for (const item of items) {
                if (item?.instrumental) continue
                const lyrics = (item?.plainLyrics || stripLrcTimestamps(item?.syncedLyrics || "")).trim()
                if (!lyrics) continue

                results.push({
                    source: "LRCLIB",
                    key: String(item.id),
                    artist: item.artistName || "",
                    title: item.trackName || title,
                    originalQuery: query,
                    lyrics
                })
                if (results.length >= 4) break
            }
            return results
        } catch (err) {
            console.error("LRCLIB search error:", err)
            return []
        }
    }

    private static getLRCLIB = async (song: LyricSearchResult): Promise<string> => {
        try {
            const response = await fetchWithNet(`https://lrclib.net/api/get/${encodeURIComponent(song.key)}`, {
                headers: { "User-Agent": "FreeShow (https://freeshow.app)", Accept: "application/json" }
            })
            if (!response.ok) return ""
            const item = await response.json()
            return (item?.plainLyrics || stripLrcTimestamps(item?.syncedLyrics || "")).trim()
        } catch (err) {
            console.error("LRCLIB get error:", err)
            return ""
        }
    }

    // GENIUS
    private static getGeniusClient = () => {
        const Genius = require("genius-lyrics")
        const client = new Genius.Client()
        if (client.request?.get) {
            client.request.get = async (route: string) => {
                const url = route.startsWith("http") ? route : `https://genius.com${route}`
                const res = await fetchWithNet(url, { headers: { "User-Agent": BROWSER_USER_AGENT } })
                return res.text()
            }
        }
        return client
    }

    private static searchGenius = async (artist: string, title: string): Promise<LyricSearchResult[]> => {
        try {
            const query = (artist ? `${title} ${artist}` : title).trim()
            if (!query) return []

            const response = await fetchWithNet(`https://genius.com/api/search/song?per_page=5&q=${encodeURIComponent(query)}`, {
                headers: {
                    "User-Agent": BROWSER_USER_AGENT,
                    Accept: "application/json"
                }
            })
            if (!response.ok) return []

            const data = await response.json()
            const sections = Array.isArray(data?.response?.sections) ? data.response.sections : []
            const songs: LyricSearchResult[] = []
            for (const section of sections) {
                const hits = Array.isArray(section?.hits) ? section.hits : []
                for (const hit of hits) {
                    if (hit?.type !== "song" || !hit?.result) continue
                    const res = hit.result
                    const key = res.url || (res.id !== undefined && res.id !== null ? String(res.id) : "")
                    if (!key) continue

                    songs.push({
                        source: "Genius",
                        key,
                        artist: res.primary_artist?.name || res.artist_names || "",
                        title: res.title || "",
                        originalQuery: query
                    })
                    if (songs.length >= 3) return songs
                }
            }
            return songs
        } catch (err) {
            console.error(err)
            return []
        }
    }

    // Would greatly prefer to just load via url or id, but the api fails often with these methods (malformed json)
    private static getGenius = async (song: LyricSearchResult): Promise<string> => {
        try {
            if (song.key?.startsWith("https://")) {
                const response = await fetchWithNet(song.key, {
                    headers: { "User-Agent": BROWSER_USER_AGENT }
                })
                if (response.ok) {
                    const html = await response.text()
                    const extracted = extractGeniusLyricsFromHtml(html)
                    if (extracted) return extracted
                }
            }

            const client = this.getGeniusClient()
            const searchedSongs = await client.songs.search(song.originalQuery || `${song.title} ${song.artist}`.trim())
            let result = ""
            for (const searchedSong of searchedSongs) {
                if (searchedSong.url === song.key || searchedSong.id.toString() === song.key || searchedSong.title.toLowerCase() === song.title.toLowerCase()) {
                    result = await searchedSong.lyrics()
                    // remove extra song info
                    result = result.replace(/^[\s\S]*(?:\d*\s*Contributors?|Read More|Lyrics)\s*/i, "").trim()
                    break
                }
            }
            return result
        } catch (err) {
            console.error(err)
            return ""
        }
    }

    // HYMNARY
    private static searchHymnary = async (title: string) => {
        try {
            const url = `https://hymnary.org/search?qu=%20tuneTitle%3A${encodeURIComponent(title)}%20media%3Atext%20in%3Atexts&export=csv`
            const response = await axios.get(url, { timeout: 10000 })
            const csv = await response.data
            if (typeof csv !== "string") return []
            const songs = LyricSearch.csvToArray(csv, ",")
            if (songs.length > 0) songs.splice(0, 1)
            for (let i = songs.length - 1; i >= 0; i--) if (songs[i].length < 7) songs.splice(i, 1)
            if (songs.length > 3) songs.splice(3, songs.length - 3)
            return songs.map((song: any) => LyricSearch.convertHymnaryToResult(song, title))
        } catch (err) {
            console.error(err)
            return []
        }
    }

    private static getHymnary = async (song: LyricSearchResult) => {
        try {
            const url = `https://hymnary.org/text/${song.key}`
            const response = await axios.get(url, { timeout: 10000 })
            const html = await response.data
            if (typeof html !== "string") return ""
            return this.getLyricFromHtml(html, /<div property=['"]text['"]>([\s\S]*?)<\/div>/g)
        } catch (err) {
            console.error(err)
            return ""
        }
    }

    private static convertHymnaryToResult = (hymnaryResult: any, originalQuery: string) => {
        return {
            source: "Hymnary",
            key: hymnaryResult[4],
            artist: hymnaryResult[6],
            title: hymnaryResult[0],
            originalQuery
        } as LyricSearchResult
    }

    // Letras
    private static searchLetras = async (title: string) => {
        try {
            const url = `https://solr.sscdn.co/letras/m1/?q=${encodeURIComponent(title)}`
            const response = await axios.get(url, { timeout: 10000 })
            const data = response.data
            if (typeof data !== "string") return []
            const json = JSON.parse(data.replace("LetrasSug(", "").slice(0, -2))
            const songs = json.response.docs.filter((a: any) => a.id.startsWith("mus"))
            return songs.map((song: any) => LyricSearch.convertLetrasToResult(song, title))
        } catch (err) {
            console.error(err)
            return []
        }
    }

    private static convertLetrasToResult = (letrasResult: any, originalQuery: string) => {
        return {
            source: "Letras",
            key: `${letrasResult.dns}/${letrasResult.url}`,
            artist: letrasResult.art,
            title: letrasResult.txt,
            originalQuery
        } as LyricSearchResult
    }

    private static getLetras = async (song: LyricSearchResult) => {
        try {
            const url = `https://www.letras.mus.br/${song.key}`
            const html = await LyricSearch.ugFetch(url)
            if (typeof html !== "string") return ""
            return this.getLyricFromHtml(html, /<div class=\"lyric-original\">([\s\S]*?)<\/div>/g)
        } catch (err) {
            console.error(err)
            return ""
        }
    }

    private static getLyricFromHtml = (songHtml: string, regex: RegExp) => {
        let result = ""
        const match = regex.exec(songHtml)
        if (match) {
            result = match[0]
            result = result.replace(/<br\s*\/?>/gi, "\n")
            result = result.replaceAll("\n\n", "\n").replaceAll("\n\r\n", "\n")
            result = result.replaceAll("</p>", "\n\n")
            result = result.replaceAll("\n\n\n", "\n\n").replaceAll("\n\r\n\n", "\n\n")
            result = result.replace(/<[^>]*>?/gm, "")
            result = result.replaceAll("&#39;", "'")

            const lines = result.split("\n")
            const newLines: string[] = []
            lines.pop() // remove source
            lines.forEach((line) => {
                const contents = line.replace(/^\d+\s+/gm, "").trim() // remove leading numbers
                newLines.push(contents)
            })
            result = newLines.join("\n").trim()
        }
        return result
    }

    // ULTIMATE GUITAR
    private static ugHeaders = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
    }

    private static parseUGStore = (html: string) => {
        const match = html.match(/class=['"]js-store['"][^>]*data-content=['"]([^'"]+)['"]/)
        if (!match) return null
        try {
            return JSON.parse(
                match[1]
                    .replace(/&quot;/g, '"')
                    .replace(/&#039;/g, "'")
                    .replace(/&amp;/g, "&")
            )
        } catch {
            return null
        }
    }

    private static ugFetch = async (url: string) => {
        const response = await fetchWithNet(url, { headers: LyricSearch.ugHeaders })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.text()
    }

    private static searchUltimateGuitar = async (artist: string, title: string, rankContext?: string): Promise<LyricSearchResult[]> => {
        try {
            const query = (artist ? `${title} ${artist}` : title).trim()
            if (!query) return []

            const url = `https://www.ultimate-guitar.com/search.php?search_type=title&value=${encodeURIComponent(query)}&type=300`
            const html = await LyricSearch.ugFetch(url)
            const store = LyricSearch.parseUGStore(html)
            const rawResults: any[] = store?.store?.page?.data?.results
            if (!Array.isArray(rawResults)) return []

            const filtered = rawResults.filter((r: any) => r && (r.tab_url || r.url) && r.type?.toLowerCase() !== "pro" && r.type?.toLowerCase() !== "official" && !r.marketing_type)

            const contextNorm = normalizeLyricsText(rankContext || query)
            const contextTokens = new Set(contextNorm.split(" ").filter(Boolean))
            const contextCompact = contextNorm.replace(/\s+/g, "")

            const scored = filtered.map((r: any) => {
                const songName = r.song_name || r.title || ""
                const artistName = r.artist_name || r.artist || ""
                const titleNorm = normalizeLyricsText(songName)
                const artistNorm = normalizeLyricsText(artistName)
                const candTokens = new Set(`${titleNorm} ${artistNorm}`.trim().split(" ").filter(Boolean))

                let overlap = 0
                for (const token of candTokens) {
                    if (contextTokens.has(token)) overlap++
                }

                let score = overlap * 10
                if (candTokens.size > 0) {
                    score += Math.round((overlap / candTokens.size) * 10)
                }

                const titleCompact = titleNorm.replace(/\s+/g, "")
                const artistCompact = artistNorm.replace(/\s+/g, "")
                if (titleCompact.length >= 4 && contextCompact.includes(titleCompact)) {
                    score += 25
                }
                if (artistCompact.length >= 4 && contextCompact.includes(artistCompact)) {
                    score += 25
                }

                return {
                    raw: r,
                    dedupKey: titleNorm || artistNorm ? `${titleNorm}|${artistNorm}` : r.tab_url || r.url || "",
                    score,
                    votes: Number(r.votes) || 0,
                    rating: Number(r.rating) || 0
                }
            })

            scored.sort((a, b) => b.score - a.score || b.votes - a.votes || b.rating - a.rating)

            const deduped: any[] = []
            const seen = new Set<string>()
            for (const item of scored) {
                if (seen.has(item.dedupKey)) continue
                seen.add(item.dedupKey)
                deduped.push(item.raw)
                if (deduped.length >= 4) break
            }

            return deduped.map((song: any) => LyricSearch.convertUltimateGuitarToResult(song, query))
        } catch (err) {
            console.error("Ultimate Guitar search error:", err)
            return []
        }
    }

    private static getUltimateGuitar = async (song: LyricSearchResult) => {
        try {
            const html = await LyricSearch.ugFetch(song.key)
            const store = LyricSearch.parseUGStore(html)
            const content: string = store?.store?.page?.data?.tab_view?.wiki_tab?.content
            if (content) return decodeEntities(content.replace(/(\[\/ch\]|\[\/tab\]|\[tab\]|\[ch\])/gi, "").replace(/^[ \t]+/gm, ""))
            return ""
        } catch (err) {
            console.error(err)
            return ""
        }
    }

    private static convertUltimateGuitarToResult = (ultimateGuitarResult: any, originalQuery: string) => {
        return {
            source: "Ultimate Guitar",
            key: ultimateGuitarResult.tab_url || ultimateGuitarResult.url || "",
            artist: ultimateGuitarResult.artist_name || ultimateGuitarResult.artist || "",
            title: ultimateGuitarResult.song_name || ultimateGuitarResult.title || "",
            originalQuery
        } as LyricSearchResult
    }

    // ref: http://stackoverflow.com/a/1293163/2343
    // This will parse a delimited string into an array of
    // arrays. The default delimiter is the comma, but this
    // can be overriden in the second argument.
    static csvToArray(strData: string, strDelimiter: string) {
        if (!strData) return []
        strDelimiter = strDelimiter || ","

        const objPattern = new RegExp("(\\" + strDelimiter + "|\\r?\\n|\\r|^)" + '(?:"([^"]*(?:""[^"]*)*)"|' + '([^"\\' + strDelimiter + "\\r\\n]*))", "gi")

        const arrData: string[][] = [[]]
        let arrMatches: RegExpExecArray | null = null
        while ((arrMatches = objPattern.exec(strData))) {
            const strMatchedDelimiter = arrMatches[1]
            if (strMatchedDelimiter.length && strMatchedDelimiter !== strDelimiter) {
                arrData.push([])
            }

            let strMatchedValue: string
            if (arrMatches[2]) strMatchedValue = arrMatches[2].replace(new RegExp('""', "g"), '"')
            else strMatchedValue = arrMatches[3]

            arrData[arrData.length - 1].push(strMatchedValue)
        }
        return arrData
    }
}
