import { getExtension } from "../../helpers/media"

// https://www.pexels.com/api/documentation/#videos

export interface PexelsOptions {
    page?: number
    perPage?: number
}

export interface PexelsResult {
    items: any[]
    error?: "missing_key" | "unauthorized" | "error"
    hasMore: boolean
}

const cache: Record<string, PexelsResult> = {}

export function pickBestPexelsVideoFile(videoFiles: any[] = []): string {
    const mp4Files = videoFiles.filter((f) => f?.link && (f.file_type === "video/mp4" || /\.mp4(?:$|\?)/i.test(f.link)))
    const candidates = mp4Files.length ? mp4Files : videoFiles.filter((f) => f?.link)
    if (!candidates.length) return ""

    const score = (f: any) => {
        const w = Number(f.width) || 0
        const h = Number(f.height) || 0
        const isLandscape = w >= h ? 1 : 0
        const isIdealHd = w >= 1280 && w <= 1920 ? 1 : 0
        const widthScore = isIdealHd ? w : w > 1920 ? 1920 - (w - 1920) * 0.01 : w
        return isLandscape * 1_000_000 + isIdealHd * 100_000 + widthScore
    }

    return [...candidates].sort((a, b) => score(b) - score(a))[0]?.link || ""
}

function getVideoName(video: any): string {
    const slug = (video.url || "").replace(/\/+$/, "").split("/").pop()?.replace(/-\d+$/, "").replace(/-/g, " ").trim()
    if (slug) return slug
    return video.user?.name ? `${video.user.name} (Pexels)` : "Pexels Video"
}

export async function loadFromPexels(query = "", apiKey = "", options: PexelsOptions = {}): Promise<PexelsResult> {
    const key = apiKey.trim()
    if (!key) return { items: [], error: "missing_key", hasMore: false }

    const trimmedQuery = query.trim()
    const page = options.page && options.page > 1 ? options.page : 1
    const perPage = options.perPage || 30
    const cacheKey = `${key.slice(-8)}|${trimmedQuery}|${page}|${perPage}`
    if (cache[cacheKey]) return cache[cacheKey]

    const params = new URLSearchParams({
        per_page: String(perPage),
        page: String(page)
    })
    let endpoint = "https://api.pexels.com/videos/popular"
    if (trimmedQuery) {
        endpoint = "https://api.pexels.com/videos/search"
        params.set("query", trimmedQuery)
        params.set("orientation", "landscape")
    }

    try {
        const response = await fetch(`${endpoint}?${params.toString()}`, {
            headers: { Authorization: key }
        })
        if (response.status === 401 || response.status === 403) {
            return { items: [], error: "unauthorized", hasMore: false }
        }
        if (!response.ok) {
            return { items: [], error: "error", hasMore: false }
        }

        const data = await response.json()
        const rawVideos = Array.isArray(data?.videos) ? data.videos : []

        const items = rawVideos
            .map((video: any) => {
                const path = pickBestPexelsVideoFile(video.video_files)
                if (!path) return null

                const previewUrl = video.image || video.video_pictures?.[0]?.picture || ""
                const name = getVideoName(video)

                return {
                    path,
                    previewUrl,
                    name,
                    extension: getExtension(path) || "mp4",
                    credits: {
                        type: "pexels",
                        photo: name,
                        photoUrl: video.url || "https://www.pexels.com/",
                        artist: video.user?.name || "Pexels",
                        artistUrl: video.user?.url || "https://www.pexels.com/",
                        downloadUrl: path,
                        homepage: "https://www.pexels.com/"
                    }
                }
            })
            .filter(Boolean)

        const result: PexelsResult = {
            items,
            hasMore: Boolean(data?.next_page) || items.length >= perPage
        }
        if (items.length > 0) cache[cacheKey] = result
        return result
    } catch (error) {
        console.error(error)
        return { items: [], error: "error", hasMore: false }
    }
}
