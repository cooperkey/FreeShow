import { getKey } from "../../../values/keys"
import { getExtension } from "../../helpers/media"

// https://pixabay.com/api/docs/

export type PixabayVideoType = "all" | "animation" | "film"

export interface PixabayOptions {
    videoType?: PixabayVideoType
    category?: string
    page?: number
    perPage?: number
}

const cache: Record<string, any[]> = {}

export async function loadFromPixabay(query = "", video = false, options: PixabayOptions = {}): Promise<any[]> {
    const page = options.page && options.page > 1 ? options.page : 1
    const perPage = options.perPage || 40
    const videoType = video ? options.videoType || "" : ""
    const category = options.category || ""
    const cacheKey = `${query}|${video}|${videoType}|${category}|${page}|${perPage}`
    if (cache[cacheKey]) return cache[cacheKey]

    const params = new URLSearchParams({
        key: getKey("pixabay"),
        safesearch: "true",
        per_page: String(perPage),
        page: String(page),
        q: query
    })
    if (videoType) params.set("video_type", videoType)
    if (category) params.set("category", category)

    const url = `https://pixabay.com/api/${video ? "videos/" : ""}?${params.toString()}`

    try {
        const response = await fetch(url)
        if (!response.ok) return []

        const data = await response.json()
        const rawHits = Array.isArray(data?.hits) ? data.hits : []

        const hits = rawHits
            .map((media) => {
                const videoUrl = media.videos?.large?.url || media.videos?.medium?.url || media.videos?.small?.url || media.videos?.tiny?.url || ""
                const path = video ? videoUrl : media.largeImageURL || media.webformatURL || ""
                if (!path) return null

                const previewUrl = video ? media.videos?.small?.thumbnail || media.videos?.medium?.thumbnail || media.videos?.tiny?.thumbnail || media.videos?.large?.thumbnail || "" : media.previewURL || media.webformatURL || ""

                return {
                    path,
                    previewUrl,
                    name: media.tags || (video ? "Pixabay Video" : "Pixabay Image"),
                    extension: getExtension(path) || (video ? "mp4" : "jpg"),
                    credits: getPixabayCredits(media, path)
                }
            })
            .filter(Boolean)

        if (hits.length > 0) cache[cacheKey] = hits
        return hits
    } catch (error) {
        console.error(error)
        return []
    }
}

function getPixabayCredits(media: any, downloadUrl: string) {
    return {
        type: "pixabay",
        photo: media.tags,
        photoUrl: media.pageURL,
        likes: media.likes,
        artist: media.user,
        artistUrl: `https://pixabay.com/users/${media.user}-${media.user_id}/`,
        downloadUrl: downloadUrl || media.largeImageURL || "",
        homepage: "https://pixabay.com/"
    }
}
