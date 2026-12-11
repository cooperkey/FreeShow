import type { LLMCompletionOptions } from "../../../../types/ai/Ai"
import { fetchRequest } from "../../../utils/requests"
import { APIModel, type ModelOption } from "./APIProvider"

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
const YOUTUBE_VIDEO_TIMEOUT_MS = 90000
const YOUTUBE_LYRICS_MODELS = ["gemini-2.5-flash", "gemini-3.1-flash-lite"]

export function cleanGeminiExtractedLyrics(raw: string): string {
    if (!raw || typeof raw !== "string") return ""

    let text = raw.replace(/\r\n/g, "\n").trim()
    text = text.replace(/^(?:here\s+(?:are|is)\s+(?:the\s+)?(?:song\s+)?lyrics|lyrics)\s*:?\s*\n+/i, "").trim()
    text = text
        .replace(/^```[^\n]*\n?/, "")
        .replace(/\n?```$/, "")
        .trim()
    text = text.replace(/\n{3,}/g, "\n\n").trim()

    if (!text || /^NO_LYRICS\b/i.test(text)) return ""

    const nonEmptyLines = text
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
    if (nonEmptyLines.length < 2 || text.length < 20) return ""

    return text
}

class GoogleProvider extends APIModel {
    readonly id = "google"
    readonly fallbackModel = "gemini-3.1-flash-lite"

    private getHeaders(apiKey: string) {
        return { "x-goog-api-key": apiKey, "content-type": "application/json" }
    }

    private cleanSchema(schema: any): any {
        if (Array.isArray(schema)) return schema.map((s) => this.cleanSchema(s))
        if (!schema || typeof schema !== "object") return schema

        const { additionalProperties, ...rest } = schema
        return Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, this.cleanSchema(v)]))
    }

    async fetchModels(apiKey: string): Promise<ModelOption[]> {
        if (!apiKey) return []
        try {
            const { data } = await fetchRequest(API_BASE, { headers: this.getHeaders(apiKey), timeout: this.REQUEST_TIMEOUT })
            return (Array.isArray(data?.models) ? data.models : [])
                .filter((m: any) => m.supportedGenerationMethods?.includes("generateContent"))
                .map((m: any) => ({
                    id: typeof m.name === "string" ? m.name.replace(/^models\//, "") : m.name,
                    name: m.displayName || m.name
                }))
        } catch {
            return []
        }
    }

    async testConnection(apiKey: string, model: string) {
        const endpoint = model ? `${API_BASE}/${encodeURIComponent(model)}` : API_BASE
        return this.testEndpoint(endpoint, this.getHeaders(apiKey), "GET")
    }

    async complete(apiKey: string, model: string, options: LLMCompletionOptions): Promise<string> {
        const targetModel = model || this.fallbackModel
        const isModern = !/^gemini-[12]\./.test(targetModel)
        const generationConfig: any = {
            temperature: options.temperature ?? 0,
            maxOutputTokens: options.maxTokens ?? (isModern ? 4096 : 1024)
        }
        if (/^gemini-2\.5/.test(targetModel)) generationConfig.thinkingConfig = { thinkingBudget: /pro/.test(targetModel) ? 128 : 0 }
        if (options.jsonSchema) {
            generationConfig.responseMimeType = "application/json"
            generationConfig.responseSchema = this.cleanSchema(options.jsonSchema)
        }

        const body: any = {
            contents: [{ role: "user", parts: [{ text: options.prompt }] }],
            generationConfig
        }
        if (options.systemPrompt) {
            body.systemInstruction = { parts: [{ text: options.systemPrompt }] }
        }

        try {
            const { data } = await fetchRequest(`${API_BASE}/${encodeURIComponent(targetModel)}:generateContent`, {
                method: "POST",
                body,
                headers: this.getHeaders(apiKey),
                timeout: this.REQUEST_TIMEOUT,
                signal: options.signal
            })

            if (data?.promptFeedback?.blockReason) throw new Error(`Request was refused by the model: ${data.promptFeedback.blockReason}`)

            const candidate = data?.candidates?.[0]
            if (candidate?.finishReason === "SAFETY") throw new Error("Request was refused by the model due to safety reasons")

            const parts = candidate?.content?.parts
            if (!Array.isArray(parts) && candidate?.finishReason === "MAX_TOKENS") {
                throw new Error("The model spent its whole token budget without producing an answer (finishReason MAX_TOKENS)")
            }

            return Array.isArray(parts) ? parts.map((p: any) => p?.text || "").join("") : ""
        } catch (err) {
            throw this.toLLMError(err)
        }
    }

    async extractYouTubeLyrics(videoId: string, apiKey: string, preferredModel = ""): Promise<string> {
        if (!apiKey) throw new Error("Missing Gemini API key")
        if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) throw new Error("Invalid YouTube video ID")

        const candidates = [...new Set([preferredModel, ...YOUTUBE_LYRICS_MODELS].filter(Boolean))]
        const prompt = [
            "Extract the complete song lyrics from this YouTube video.",
            "First read any on-screen lyrics shown in the video frames; also listen to the sung audio to transcribe or fill in any missing or unclear lines.",
            "Preserve the exact original language(s) (English, Tagalog/Filipino, or mixed Taglish) — do NOT translate.",
            "Format into stanzas separated by blank lines with bracketed section headers ([Verse 1], [Pre-Chorus], [Chorus], [Bridge], [Outro]) when identifiable.",
            "Output ONLY the lyrics — no timestamps, chords, commentary, credits, or markdown code fences.",
            "If the video contains no song lyrics, respond with exactly NO_LYRICS."
        ].join("\n")

        const callModel = async (targetModel: string, includeVideoMetadata: boolean): Promise<string> => {
            const generationConfig: any = { temperature: 0, maxOutputTokens: 4096 }
            if (/^gemini-2\.5/.test(targetModel)) generationConfig.thinkingConfig = { thinkingBudget: /pro/.test(targetModel) ? 128 : 0 }

            const videoPart: any = {
                file_data: { file_uri: `https://www.youtube.com/watch?v=${videoId}` }
            }
            if (includeVideoMetadata) videoPart.video_metadata = { fps: 0.5 }

            const body = {
                contents: [{ role: "user", parts: [videoPart, { text: prompt }] }],
                generationConfig
            }

            const { data } = await fetchRequest(`${API_BASE}/${encodeURIComponent(targetModel)}:generateContent`, {
                method: "POST",
                body,
                headers: this.getHeaders(apiKey),
                timeout: YOUTUBE_VIDEO_TIMEOUT_MS
            })

            if (data?.promptFeedback?.blockReason) throw new Error(`Request was refused by the model: ${data.promptFeedback.blockReason}`)

            const candidate = data?.candidates?.[0]
            if (candidate?.finishReason === "SAFETY" || candidate?.finishReason === "RECITATION") {
                throw new Error(`Request was refused by the model (${candidate.finishReason})`)
            }

            const parts = candidate?.content?.parts
            if (!Array.isArray(parts) && candidate?.finishReason === "MAX_TOKENS") {
                throw new Error("The model spent its whole token budget without producing an answer (finishReason MAX_TOKENS)")
            }

            const raw = Array.isArray(parts) ? parts.map((p: any) => p?.text || "").join("") : ""
            return cleanGeminiExtractedLyrics(raw)
        }

        for (let i = 0; i < candidates.length; i++) {
            const targetModel = candidates[i]
            try {
                return await callModel(targetModel, true)
            } catch (err: any) {
                const status = err?.response?.status
                const msg = String(err?.response?.data?.error?.message || err?.message || "")
                if (status === 400 && /(?:video_metadata|fps)/i.test(msg)) {
                    try {
                        return await callModel(targetModel, false)
                    } catch (retryErr: any) {
                        if (retryErr?.response?.status === 404 && i < candidates.length - 1) continue
                        throw this.toLLMError(retryErr)
                    }
                }
                if (status === 404 && i < candidates.length - 1) continue
                throw this.toLLMError(err)
            }
        }

        return ""
    }
}

export const googleProvider = new GoogleProvider()
