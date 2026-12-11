import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("electron", () => ({
    net: {
        fetch: (...args: Parameters<typeof fetch>) => globalThis.fetch(...args)
    }
}))

vi.mock("./requests", () => ({
    fetchRequest: vi.fn(async () => ({ data: "" }))
}))

import { cleanGeminiExtractedLyrics } from "../ai/llm/providers/google"
import { LyricSearch, cleanYouTubeDescriptionLyrics, cleanYouTubeSongTitle, extractYouTubeVideoId, parseYouTubeCaptionsJson3, parseYouTubeCaptionsXml, rankYouTubeCaptionTracks } from "./LyricSearch"
import { fetchRequest } from "./requests"

function makeUgHtml(results: any[]) {
    const encoded = JSON.stringify({ store: { page: { data: { results } } } })
        .replace(/&/g, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;")
    return `<div class="js-store" data-content="${encoded}"></div>`
}

describe("extractYouTubeVideoId", () => {
    it("parses standard watch URLs and preserves video ID casing even with Drawer-capitalized scheme", () => {
        expect(extractYouTubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ")
        expect(extractYouTubeVideoId("Https://www.youtube.com/watch?v=AbCdEf_1234&list=PLxyz")).toBe("AbCdEf_1234")
    })

    it("parses youtu.be, shorts, live, embed, youtube-nocookie, and music.youtube.com URLs", () => {
        expect(extractYouTubeVideoId("https://youtu.be/AbCdEf-1234?si=abc")).toBe("AbCdEf-1234")
        expect(extractYouTubeVideoId("https://youtube.com/shorts/XyZ_9876543")).toBe("XyZ_9876543")
        expect(extractYouTubeVideoId("https://www.youtube.com/live/LiveId_1234?feature=share")).toBe("LiveId_1234")
        expect(extractYouTubeVideoId("https://www.youtube.com/embed/EmbId_12345")).toBe("EmbId_12345")
        expect(extractYouTubeVideoId("https://www.youtube-nocookie.com/embed/pVl92UnH6SE")).toBe("pVl92UnH6SE")
        expect(extractYouTubeVideoId("youtube-nocookie.com/embed/pVl92UnH6SE")).toBe("pVl92UnH6SE")
        expect(extractYouTubeVideoId("https://music.youtube.com/watch?v=MusId_12345")).toBe("MusId_12345")
    })

    it("returns null for non-YouTube URLs or plain song titles", () => {
        expect(extractYouTubeVideoId("Amazing Grace")).toBeNull()
        expect(extractYouTubeVideoId("https://vimeo.com/123456")).toBeNull()
        expect(extractYouTubeVideoId("https://youtube.com/watch?v=short")).toBeNull()
    })
})

describe("cleanYouTubeSongTitle", () => {
    it("strips official/lyric/live tags while preserving song title", () => {
        expect(cleanYouTubeSongTitle("Victory Worship - Safe (Official Lyric Video)")).toBe("Victory Worship - Safe")
        expect(cleanYouTubeSongTitle("Tahan Na | Official Music Video [Tagalog Worship]")).toBe("Tahan Na")
        expect(cleanYouTubeSongTitle("Way Maker - Live Worship (With Lyrics) [HD]")).toBe("Way Maker")
        expect(cleanYouTubeSongTitle("Wala Nang Iba (with Lyrics) - Faithmusic Manila")).toBe("Wala Nang Iba - Faithmusic Manila")
    })

    it("strips unbracketed noise, trailing bare lyrics, and by: prefixes/suffixes while keeping title and artist", () => {
        expect(cleanYouTubeSongTitle("Wala Nang Iba with Lyrics - Faithmusic Manila")).toBe("Wala Nang Iba - Faithmusic Manila")
        expect(cleanYouTubeSongTitle("Victory Worship - Safe Official Lyric Video")).toBe("Victory Worship - Safe")
        expect(cleanYouTubeSongTitle("Tahan Na Official Music Video")).toBe("Tahan Na")
        expect(cleanYouTubeSongTitle("Amazing Grace Lyrics")).toBe("Amazing Grace")
        expect(cleanYouTubeSongTitle("By: Faithmusic Manila - Wala Nang Iba")).toBe("Faithmusic Manila - Wala Nang Iba")
        expect(cleanYouTubeSongTitle("Wala Nang Iba - by: Faithmusic Manila")).toBe("Wala Nang Iba - Faithmusic Manila")
        expect(cleanYouTubeSongTitle("Wala Nang Iba by:")).toBe("Wala Nang Iba")
    })
})

describe("cleanYouTubeDescriptionLyrics", () => {
    it("extracts multi-stanza lyrics after Lyrics header and strips social/promo lines", () => {
        const desc = `Listen on Spotify: https://open.spotify.com/track/123
Subscribe to our channel!

Lyrics:
Verse 1
Sa piling Mo ay may kapayapaan
Hindi magkukulang ang Iyong biyaya
Ikaw ang tanglaw sa kadiliman
Purihin Ka magpakailanman

Chorus
Hesus Ikaw ang buhay ko
Sa 'Yo lamang ang papuri ko

Follow us on Instagram @worshipph
CCLI #7123456`

        const cleaned = cleanYouTubeDescriptionLyrics(desc)
        expect(cleaned).toContain("Sa piling Mo ay may kapayapaan")
        expect(cleaned).toContain("Chorus\nHesus Ikaw ang buhay ko")
        expect(cleaned).not.toContain("Spotify")
        expect(cleaned).not.toContain("Instagram")
        expect(cleaned).not.toContain("CCLI")
    })

    it("rejects pure promo descriptions with no lyrics", () => {
        const promo = `Watch our official video on YouTube https://youtu.be/abc
0:00 Intro
0:45 Sermon
Produced by Media Team
Subscribe and hit the bell!
Follow us @church`
        expect(cleanYouTubeDescriptionLyrics(promo)).toBe("")
    })
})

describe("rankYouTubeCaptionTracks", () => {
    it("prioritizes manual Tagalog/Filipino/English tracks over ASR auto-captions", () => {
        const ranked = rankYouTubeCaptionTracks([
            { baseUrl: "https://yt/asr-en", languageCode: "en", kind: "asr" },
            { baseUrl: "https://yt/man-es", languageCode: "es" },
            { baseUrl: "https://yt/man-tl", languageCode: "tl" },
            { baseUrl: "https://yt/man-en", languageCode: "en" }
        ])

        expect(ranked[0]).toMatchObject({ languageCode: "tl", source: "YT (tl)", isAsr: false })
        expect(ranked[1]).toMatchObject({ languageCode: "en", source: "YT (en)", isAsr: false })
        expect(ranked[2]).toMatchObject({ languageCode: "es", source: "YT Captions", isAsr: false })
    })

    it("labels fil tracks as YT (fil)", () => {
        const ranked = rankYouTubeCaptionTracks([{ baseUrl: "https://yt/fil", languageCode: "fil-PH" }])
        expect(ranked[0]).toMatchObject({ languageCode: "fil-PH", source: "YT (fil)" })
    })
})

describe("caption parsers", () => {
    it("parses json3 captions, skips [Music], deduplicates repeats, and inserts stanza breaks on >=2s pauses", () => {
        const json3 = JSON.stringify({
            events: [
                { tStartMs: 0, dDurationMs: 2000, segs: [{ utf8: "[Music]" }] },
                { tStartMs: 2000, dDurationMs: 2000, segs: [{ utf8: "Lord I give You my heart" }] },
                { tStartMs: 4000, dDurationMs: 2000, segs: [{ utf8: "Lord I give You my heart" }] },
                { tStartMs: 4200, dDurationMs: 2000, segs: [{ utf8: "I give You my soul" }] },
                { tStartMs: 9000, dDurationMs: 2000, segs: [{ utf8: "I live for You alone" }] }
            ]
        })

        expect(parseYouTubeCaptionsJson3(json3)).toBe("Lord I give You my heart\nI give You my soul\n\nI live for You alone")
    })

    it("parses timedtext XML (<text> and <p>) with HTML entities and stanza breaks", () => {
        const xml = `<transcript>
            <text start="1.0" dur="2.0">Amazing grace, how sweet the sound</text>
            <text start="3.1" dur="2.0">That saved a wretch like &#39;me&#39;</text>
            <text start="8.5" dur="2.0">[Applause]</text>
            <text start="11.0" dur="2.0">I once was lost, but now am found</text>
        </transcript>`

        expect(parseYouTubeCaptionsXml(xml)).toBe("Amazing grace, how sweet the sound\nThat saved a wretch like 'me'\n\nI once was lost, but now am found")
    })
})

describe("LyricSearch cache & LRCLIB integration", () => {
    const originalFetch = globalThis.fetch

    beforeEach(() => {
        vi.restoreAllMocks()
    })

    afterEach(() => {
        globalThis.fetch = originalFetch
    })

    it("does not cache empty search results and returns LRCLIB lyrics when available", async () => {
        let lrclibCalls = 0
        globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input)
            if (url.startsWith("https://lrclib.net/api/search")) {
                lrclibCalls++
                if (lrclibCalls === 1) {
                    return new Response(JSON.stringify([]), { status: 200 })
                }
                return new Response(
                    JSON.stringify([
                        {
                            id: 42,
                            trackName: "UniqueLRCTestSong",
                            artistName: "Test Artist",
                            plainLyrics: "Line one\nLine two",
                            instrumental: false
                        }
                    ]),
                    { status: 200 }
                )
            }
            return new Response("", { status: 404 })
        }) as any

        const first = await LyricSearch.search("", "UniqueLRCTestSong991")
        expect(first).toEqual([])

        const second = await LyricSearch.search("", "UniqueLRCTestSong991")
        expect(lrclibCalls).toBe(2)
        expect(second.some((r) => r.source === "LRCLIB" && r.lyrics === "Line one\nLine two")).toBe(true)

        const lrcItem = second.find((r) => r.source === "LRCLIB")!
        await expect(LyricSearch.get(lrcItem)).resolves.toBe("Line one\nLine two")
    })

    it("matches pVl92UnH6SE via Tier 3 segment fallback and Ultimate Guitar Tagalog/compact ranking", async () => {
        const ugUrls: string[] = []
        globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input)
            if (url.includes("youtube.com/youtubei/v1/player")) {
                return new Response(
                    JSON.stringify({
                        videoDetails: {
                            title: "Wala Nang Iba (with Lyrics) - Faithmusic Manila",
                            author: "Faith Music Manila",
                            shortDescription: "Subscribe to our channel!"
                        }
                    }),
                    { status: 200 }
                )
            }
            if (url.startsWith("https://www.ultimate-guitar.com/search.php")) {
                ugUrls.push(url)
                const parsed = new URL(url)
                const value = parsed.searchParams.get("value") || ""
                if (value === "Wala Nang Iba") {
                    return new Response(
                        makeUgHtml([
                            { song_name: "Wala Ng Iba", artist_name: "Faith Music Manila", tab_url: "https://tabs.ultimate-guitar.com/tab/pro", type: "Pro", votes: 999, rating: 5.0 },
                            { song_name: "Wala Ng Iba", artist_name: "Faith Music Manila", tab_url: "https://tabs.ultimate-guitar.com/tab/official", marketing_type: "official", votes: 999, rating: 5.0 },
                            { song_name: "Wala Ng Iba", artist_name: "Other Artist", tab_url: "https://tabs.ultimate-guitar.com/tab/other", type: "Chords", votes: 300, rating: 4.9 },
                            { song_name: "Wala Ng Iba", artist_name: "Faith Music Manila", tab_url: "https://tabs.ultimate-guitar.com/tab/fmm-low", type: "Chords", votes: 5, rating: 3.5 },
                            { song_name: "Wala Ng Iba", artist_name: "Faith Music Manila", tab_url: "https://tabs.ultimate-guitar.com/tab/fmm-high", type: "Chords", votes: 120, rating: 4.9 }
                        ]),
                        { status: 200 }
                    )
                }
                return new Response(makeUgHtml([]), { status: 200 })
            }
            if (url.startsWith("https://lrclib.net/api/search")) {
                return new Response(JSON.stringify([]), { status: 200 })
            }
            if (url.startsWith("https://genius.com/api/search/song")) {
                return new Response(JSON.stringify({ response: { sections: [] } }), { status: 200 })
            }
            return new Response("", { status: 404 })
        }) as any

        const results = await LyricSearch.search("", "https://www.youtube.com/watch?v=pVl92UnH6SE")
        expect(ugUrls.every((u) => u.includes("search_type=title&value=") && u.includes("&type=300"))).toBe(true)
        // Faithmusic Manila matches author "Faith Music Manila" so it is not searched separately
        expect(ugUrls.some((u) => decodeURIComponent(u).includes("value=Faithmusic Manila"))).toBe(false)

        const ugResults = results.filter((r) => r.source === "Ultimate Guitar")
        expect(ugResults).toHaveLength(2)
        expect(ugResults[0]).toMatchObject({
            source: "Ultimate Guitar",
            artist: "Faith Music Manila",
            title: "Wala Ng Iba",
            key: "https://tabs.ultimate-guitar.com/tab/fmm-high"
        })
        expect(ugResults[1].artist).toBe("Other Artist")
    })

    it("handles regex metacharacters in artist, deduplicates UG results, and caps at top 4", async () => {
        let requestedUrl = ""
        globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input)
            if (url.startsWith("https://www.ultimate-guitar.com/search.php")) {
                requestedUrl = url
                return new Response(
                    makeUgHtml([
                        { song_name: "Song A", artist_name: "Artist [1]+", tab_url: "https://ug/1", type: "Chords", votes: 10, rating: 4.0 },
                        { song_name: "Song A", artist_name: "Artist [1]+", tab_url: "https://ug/1b", type: "Chords", votes: 50, rating: 4.5 },
                        { song_name: "Song B", artist_name: "Artist 2", tab_url: "https://ug/2", type: "Chords", votes: 40, rating: 4.2 },
                        { song_name: "Song C", artist_name: "Artist 3", tab_url: "https://ug/3", type: "Chords", votes: 30, rating: 4.1 },
                        { song_name: "Song D", artist_name: "Artist 4", tab_url: "https://ug/4", type: "Chords", votes: 20, rating: 4.0 },
                        { song_name: "Song E", artist_name: "Artist 5", tab_url: "https://ug/5", type: "Chords", votes: 10, rating: 3.9 }
                    ]),
                    { status: 200 }
                )
            }
            if (url.startsWith("https://lrclib.net/api/search")) return new Response(JSON.stringify([]), { status: 200 })
            if (url.startsWith("https://genius.com/api/search/song")) return new Response(JSON.stringify({ response: { sections: [] } }), { status: 200 })
            return new Response("", { status: 404 })
        }) as any

        const results = await LyricSearch.search("Artist [1]+ (Live)", "Song A")
        expect(requestedUrl).toContain("https://www.ultimate-guitar.com/search.php?search_type=title&value=")
        const ug = results.filter((r) => r.source === "Ultimate Guitar")
        expect(ug).toHaveLength(4)
        expect(ug[0].key).toBe("https://ug/1b")
    })

    it("strips - Topic from author and preserves artists containing Music", async () => {
        globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input)
            if (url.includes("youtube.com/youtubei/v1/player")) {
                return new Response(
                    JSON.stringify({
                        videoDetails: {
                            title: "Oceans",
                            author: "Hillsong Worship - Topic",
                            shortDescription: ""
                        }
                    }),
                    { status: 200 }
                )
            }
            if (url.startsWith("https://www.ultimate-guitar.com/search.php")) {
                return new Response(
                    makeUgHtml([
                        { song_name: "Oceans", artist_name: "Cover Band", tab_url: "https://ug/cover", type: "Chords", votes: 500, rating: 5.0 },
                        { song_name: "Oceans", artist_name: "Hillsong Worship", tab_url: "https://ug/hillsong", type: "Chords", votes: 100, rating: 4.8 }
                    ]),
                    { status: 200 }
                )
            }
            if (url.startsWith("https://lrclib.net/api/search")) return new Response(JSON.stringify([]), { status: 200 })
            if (url.startsWith("https://genius.com/api/search/song")) return new Response(JSON.stringify({ response: { sections: [] } }), { status: 200 })
            return new Response("", { status: 404 })
        }) as any

        const results = await LyricSearch.search("", "https://www.youtube.com/watch?v=TopicVid_01")
        const ug = results.filter((r) => r.source === "Ultimate Guitar")
        expect(ug[0].artist).toBe("Hillsong Worship")
    })

    it("searches Genius and fetches Genius HTML lyrics via fetchWithNet", async () => {
        const fetchedUrls: string[] = []
        globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input)
            fetchedUrls.push(url)
            if (url.startsWith("https://genius.com/api/search/song")) {
                return new Response(
                    JSON.stringify({
                        response: {
                            sections: [
                                {
                                    hits: [
                                        { type: "artist", result: { id: 1 } },
                                        {
                                            type: "song",
                                            result: {
                                                id: 777,
                                                title: "UniqueGeniusTestSong",
                                                url: "https://genius.com/test-artist-unique-genius-lyrics",
                                                primary_artist: { name: "Test Genius Artist" }
                                            }
                                        }
                                    ]
                                }
                            ]
                        }
                    }),
                    { status: 200 }
                )
            }
            if (url === "https://genius.com/test-artist-unique-genius-lyrics") {
                return new Response(
                    `<html><body>
                        <div data-lyrics-container="true">
                            <div data-exclude-from-selection="true">10 Contributors</div>
                            First line &amp; heart<br/>
                            Second &#x27;line&#x27;
                        </div>
                        <div data-lyrics-container="true">Third line</div>
                    </body></html>`,
                    { status: 200 }
                )
            }
            if (url.startsWith("https://lrclib.net/api/search")) return new Response(JSON.stringify([]), { status: 200 })
            if (url.startsWith("https://www.ultimate-guitar.com/search.php")) return new Response(makeUgHtml([]), { status: 200 })
            return new Response("", { status: 404 })
        }) as any

        const results = await LyricSearch.search("", "UniqueGeniusTestSong882")
        expect(fetchedUrls.some((u) => u.startsWith("https://genius.com/api/search/song?per_page=5&q="))).toBe(true)

        const geniusItem = results.find((r) => r.source === "Genius")
        expect(geniusItem).toMatchObject({
            source: "Genius",
            key: "https://genius.com/test-artist-unique-genius-lyrics",
            artist: "Test Genius Artist",
            title: "UniqueGeniusTestSong"
        })

        const lyrics = await LyricSearch.get(geniusItem!)
        expect(lyrics).toBe("First line & heart\nSecond 'line'\nThird line")
    })

    it("preserves non-Latin UG titles during deduplication, skips entries without URLs, and searches Title when YouTube title is Artist - Title", async () => {
        const ugQueries: string[] = []
        globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input)
            if (url.includes("youtube.com/youtubei/v1/player")) {
                return new Response(
                    JSON.stringify({
                        videoDetails: {
                            title: "Faithmusic Manila - Wala Nang Iba",
                            author: "Faith Music Manila",
                            shortDescription: ""
                        }
                    }),
                    { status: 200 }
                )
            }
            if (url.startsWith("https://www.ultimate-guitar.com/search.php")) {
                const value = new URL(url).searchParams.get("value") || ""
                ugQueries.push(value)
                if (value === "Wala Nang Iba") {
                    return new Response(
                        makeUgHtml([
                            { song_name: "No URL Entry", artist_name: "Faith Music Manila", type: "Chords", votes: 999, rating: 5.0 },
                            { song_name: "찬양", artist_name: "가수1", tab_url: "https://ug/kr1", type: "Chords", votes: 20, rating: 4.5 },
                            { song_name: "경배", artist_name: "가수2", tab_url: "https://ug/kr2", type: "Chords", votes: 15, rating: 4.3 }
                        ]),
                        { status: 200 }
                    )
                }
                return new Response(makeUgHtml([]), { status: 200 })
            }
            if (url === "https://ug/kr1") {
                return new Response(
                    `<div class="js-store" data-content="${JSON.stringify({
                        store: { page: { data: { tab_view: { wiki_tab: { content: "[ch]C[/ch]Line &amp; 1" } } } } }
                    }).replace(/"/g, "&quot;")}"></div>`,
                    { status: 200 }
                )
            }
            if (url.startsWith("https://lrclib.net/api/search")) return new Response(JSON.stringify([]), { status: 200 })
            if (url.startsWith("https://genius.com/api/search/song")) return new Response(JSON.stringify({ response: { sections: [] } }), { status: 200 })
            return new Response("", { status: 404 })
        }) as any

        const results = await LyricSearch.search("", "https://www.youtube.com/watch?v=RevOrder_01")
        expect(ugQueries).toContain("Wala Nang Iba")
        const ug = results.filter((r) => r.source === "Ultimate Guitar")
        expect(ug).toHaveLength(2)
        expect(ug.map((r) => r.key)).toEqual(["https://ug/kr1", "https://ug/kr2"])
        await expect(LyricSearch.get(ug[0])).resolves.toBe("CLine & 1")
    })
})

describe("YouTube Gemini AI video lyric extraction", () => {
    const originalFetch = globalThis.fetch

    beforeEach(() => {
        vi.restoreAllMocks()
        vi.mocked(fetchRequest).mockReset()
    })

    afterEach(() => {
        globalThis.fetch = originalFetch
    })

    it("cleans markdown fences/preamble and rejects NO_LYRICS or trivial output", () => {
        const fenced = "Here are the lyrics:\n```text\n[Verse 1]\nHesus Ikaw ang buhay ko\nSa 'Yo lamang ang papuri ko\n```"
        expect(cleanGeminiExtractedLyrics(fenced)).toBe("[Verse 1]\nHesus Ikaw ang buhay ko\nSa 'Yo lamang ang papuri ko")
        expect(cleanGeminiExtractedLyrics("NO_LYRICS")).toBe("")
        expect(cleanGeminiExtractedLyrics("Short line")).toBe("")
    })

    it("prepends YT Video (AI) at index 0 when Gemini key is available and caches AI searches separately", async () => {
        globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input)
            if (url.includes("youtube.com/youtubei/v1/player")) {
                return new Response(
                    JSON.stringify({
                        videoDetails: {
                            title: "Worship Song (Official Lyric Video)",
                            author: "Church Music",
                            shortDescription: ""
                        }
                    }),
                    { status: 200 }
                )
            }
            if (url.startsWith("https://lrclib.net/api/search")) return new Response(JSON.stringify([]), { status: 200 })
            if (url.startsWith("https://www.ultimate-guitar.com/search.php")) return new Response("", { status: 404 })
            if (url.startsWith("https://genius.com/api/search/song")) return new Response(JSON.stringify({ response: { sections: [] } }), { status: 200 })
            return new Response("", { status: 404 })
        }) as any

        const noKeyResults = await LyricSearch.search("", "https://www.youtube.com/watch?v=AiCacheVid1", { hasGeminiKey: false })
        expect(noKeyResults.some((r) => r.source === "YT Video (AI)")).toBe(false)

        const aiResults = await LyricSearch.search("", "https://www.youtube.com/watch?v=AiCacheVid1", { hasGeminiKey: true })
        expect(aiResults[0]).toMatchObject({
            source: "YT Video (AI)",
            key: "yt-ai:AiCacheVid1",
            title: "Worship Song",
            artist: "Church Music"
        })
    })

    it("calls Gemini with YouTube file_data + fps, caches success, handles 400 metadata retry and 404 model fallback", async () => {
        const fetchMock = vi.mocked(fetchRequest)
        const calledModels: string[] = []
        const sentBodies: any[] = []

        fetchMock.mockImplementation(async (url: string, opts: any) => {
            const modelMatch = /\/models\/([^:]+):generateContent/.exec(url)
            const model = modelMatch ? decodeURIComponent(modelMatch[1]) : ""
            calledModels.push(model)
            sentBodies.push(opts?.body)

            if (model === "gemini-2.5-flash") {
                const err: any = new Error("HTTP 404")
                err.response = { status: 404, data: { error: { message: "Model not found" } } }
                throw err
            }
            if (model === "gemini-3.1-flash-lite" && opts?.body?.contents?.[0]?.parts?.[0]?.video_metadata) {
                const err: any = new Error("HTTP 400")
                err.response = { status: 400, data: { error: { message: "video_metadata fps is not supported" } } }
                throw err
            }

            return {
                status: 200,
                headers: new Headers(),
                data: {
                    candidates: [
                        {
                            finishReason: "STOP",
                            content: {
                                parts: [{ text: "[Verse 1]\nTanging Ikaw lamang Hesus\nSa piling Mo ay may galak" }]
                            }
                        }
                    ]
                }
            }
        })

        const item = {
            source: "YT Video (AI)" as const,
            key: "yt-ai:AiExtract01",
            artist: "Worship Channel",
            title: "Tanging Ikaw"
        }

        const firstLyrics = await LyricSearch.get(item, { geminiApiKey: "test-key" })
        expect(firstLyrics).toBe("[Verse 1]\nTanging Ikaw lamang Hesus\nSa piling Mo ay may galak")
        expect(calledModels).toEqual(["gemini-2.5-flash", "gemini-3.1-flash-lite", "gemini-3.1-flash-lite"])
        expect(sentBodies[0].contents[0].parts[0]).toEqual({
            file_data: { file_uri: "https://www.youtube.com/watch?v=AiExtract01" },
            video_metadata: { fps: 0.5 }
        })
        expect(sentBodies[2].contents[0].parts[0]).toEqual({
            file_data: { file_uri: "https://www.youtube.com/watch?v=AiExtract01" }
        })

        // Second call hits youtubeAiLyricsCache without calling fetchRequest again
        const callsBefore = fetchMock.mock.calls.length
        const cachedLyrics = await LyricSearch.get(item, { geminiApiKey: "test-key" })
        expect(cachedLyrics).toBe(firstLyrics)
        expect(fetchMock.mock.calls.length).toBe(callsBefore)
    })
})
