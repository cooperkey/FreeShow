import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const h = vi.hoisted(() => {
    const makeStore = <T>(initial: T) => {
        let value = initial
        const subs = new Set<(v: T) => void>()
        const set = (v: T) => {
            value = v
            subs.forEach((fn) => fn(value))
        }
        return {
            subscribe: (fn: (v: T) => void) => {
                fn(value)
                subs.add(fn)
                return () => subs.delete(fn)
            },
            set,
            update: (updater: (v: T) => T) => set(updater(value))
        }
    }

    const downloadOnlineMedia = vi.fn(async (url: string) => url)
    const locateMediaFile = vi.fn(async (p: string) => ({ path: p }))
    const clearBackground = vi.fn()
    const fadeoutAllPlayingAudio = vi.fn()
    const fadeinAllPlayingAudio = vi.fn()

    return {
        playingVideos: makeStore<any[]>([]),
        playingVideoState: makeStore<Record<string, any>>({}),
        outputs: makeStore<Record<string, any>>({}),
        media: makeStore<Record<string, any>>({}),
        playerVideos: makeStore<Record<string, any>>({}),
        projects: makeStore<Record<string, any>>({}),
        activeProject: makeStore<string | null>(null),
        isOptimizedMode: makeStore(false),
        special: makeStore<Record<string, any>>({}),
        styles: makeStore<Record<string, any>>({}),
        transitionData: makeStore<Record<string, any>>({}),
        downloadOnlineMedia,
        locateMediaFile,
        clearBackground,
        fadeoutAllPlayingAudio,
        fadeinAllPlayingAudio
    }
})

vi.mock("../../../stores", () => ({
    playingVideos: h.playingVideos,
    playingVideoState: h.playingVideoState,
    outputs: h.outputs,
    media: h.media,
    playerVideos: h.playerVideos,
    projects: h.projects,
    activeProject: h.activeProject,
    isOptimizedMode: h.isOptimizedMode,
    special: h.special,
    styles: h.styles,
    transitionData: h.transitionData
}))

vi.mock("../../../IPC/main", () => ({ requestMain: vi.fn(async () => null) }))
vi.mock("../../../audio/audioAnalyser", () => ({
    AudioAnalyser: {
        attach: vi.fn(async () => {}),
        detach: vi.fn(),
        hasSource: vi.fn(() => false),
        setSourceVolume: vi.fn(),
        rampSourceVolume: vi.fn(),
        resumeContext: vi.fn(),
        setPitch: vi.fn(),
        setTempo: vi.fn(),
        recorderActivate: vi.fn(),
        updateSource: vi.fn()
    }
}))
vi.mock("../../../audio/audioFading", () => ({
    fadeinAllPlayingAudio: h.fadeinAllPlayingAudio,
    fadeoutAllPlayingAudio: h.fadeoutAllPlayingAudio
}))
vi.mock("../../../utils/shortcuts", () => ({ playFolder: vi.fn() }))
vi.mock("../../actions/actions", () => ({ customActionActivation: vi.fn() }))
vi.mock("../../drawer/player/playerHelper", () => ({ getVimeoData: vi.fn(), getYouTubeData: vi.fn() }))
vi.mock("../../helpers/array", () => ({ clone: <T>(v: T): T => JSON.parse(JSON.stringify(v)) }))
vi.mock("../../helpers/media", () => ({
    downloadOnlineMedia: h.downloadOnlineMedia,
    encodeFilePath: (p: string) => p,
    getExtension: (p: string) => (p.includes(".") ? p.split(".").pop() || "mp4" : "mp4"),
    getMediaType: (ext: string) => (["mp4", "webm", "mov"].includes(ext) ? "video" : "image"),
    locateMediaFile: h.locateMediaFile
}))
vi.mock("../../helpers/output", () => ({
    defaultLayers: [],
    getAllOutputs: () => []
}))
vi.mock("../../helpers/showActions", () => ({ checkNextAfterMedia: vi.fn() }))
vi.mock("../../output/clear", () => ({ clearBackground: h.clearBackground }))

class FakeAudioElement {
    src = ""
    readyState = 4
    currentTime = 0
    duration = 30
    paused = true
    loop = false
    muted = false
    volume = 1
    playbackRate = 1
    preservesPitch = true
    onloadedmetadata: (() => void) | null = null
    onended: (() => void) | null = null
    onerror: ((err?: any) => void) | null = null
    play = vi.fn(async () => {
        this.paused = false
    })
    pause = vi.fn(() => {
        this.paused = true
    })
    addEventListener = vi.fn((event: string, cb: () => void) => {
        if (event === "canplay" || event === "loadedmetadata") queueMicrotask(cb)
    })
    removeEventListener = vi.fn()
}

vi.stubGlobal("HTMLAudioElement", FakeAudioElement)
vi.stubGlobal("Audio", FakeAudioElement)

import { get } from "svelte/store"
import { VideoPlayer } from "./videoPlayer"

describe("VideoPlayer state & multi-output fixes", () => {
    beforeEach(() => {
        vi.useFakeTimers()
        h.playingVideos.set([])
        h.playingVideoState.set({})
        h.outputs.set({})
        h.media.set({})
        h.special.set({})
        h.transitionData.set({})
        VideoPlayer.isFadingOut.length = 0
        VideoPlayer.isStopping.clear()
        h.downloadOnlineMedia.mockReset().mockImplementation(async (url: string) => url)
        h.locateMediaFile.mockReset().mockImplementation(async (p: string) => ({ path: p }))
    })

    afterEach(() => {
        vi.clearAllTimers()
        vi.useRealTimers()
    })

    it("clears output-scoped fadeout entries when start() restarts the video", async () => {
        const videoUrl = "https://cdn.pixabay.com/video/motion.mp4"
        const audio = new FakeAudioElement()
        audio.paused = true
        h.playingVideos.set([{ path: videoUrl, audio, linkedOutputIds: ["out1"], type: "background", volume: 1 }])
        VideoPlayer.isFadingOut.push(`${videoUrl}_out1`)

        const started = await VideoPlayer.start(videoUrl, { muted: true }, ["out1"])

        expect(started).toBe(true)
        expect(VideoPlayer.isFadingOut).toEqual([])
        expect(audio.play).toHaveBeenCalledTimes(1)
    })

    it("preserves remaining linkedOutputIds when stopping one output and removes entry on last output", async () => {
        const videoPath = "/tmp/motion.mp4"
        const audio = new FakeAudioElement()
        audio.paused = false
        h.playingVideos.set([{ path: videoPath, audio, linkedOutputIds: ["out1", "out2"], type: "background", volume: 0 }])

        await VideoPlayer.stop(videoPath, "out1")
        let current = get(h.playingVideos)
        expect(current).toHaveLength(1)
        expect(current[0].linkedOutputIds).toEqual(["out2"])
        expect(audio.pause).not.toHaveBeenCalled()

        const stopLast = VideoPlayer.stop(videoPath, "out2")
        await vi.advanceTimersByTimeAsync(900)
        await stopLast

        current = get(h.playingVideos)
        expect(current).toHaveLength(0)
        expect(audio.pause).toHaveBeenCalled()
        expect(audio.paused).toBe(true)
    })

    it("merges missing linkedOutputIds when start() overlaps an already-playing entry", async () => {
        const videoUrl = "https://cdn.pixabay.com/video/bg.mp4"
        const audio = new FakeAudioElement()
        audio.paused = false
        h.playingVideos.set([{ path: videoUrl, audio, linkedOutputIds: ["out1"], type: "background", volume: 1 }])

        const ok = await VideoPlayer.start(videoUrl, { muted: true }, ["out1", "out2"])
        expect(ok).toBe(true)

        const current = get(h.playingVideos)
        expect(current).toHaveLength(1)
        expect(current[0].linkedOutputIds).toEqual(["out1", "out2"])
    })

    it("does not attach a non-overlapping output start() to an output currently fading out", async () => {
        const videoUrl = "https://cdn.pixabay.com/video/bg-split.mp4"
        const audio1 = new FakeAudioElement()
        audio1.paused = false
        h.playingVideos.set([{ path: videoUrl, audio: audio1, linkedOutputIds: ["out1"], type: "background", volume: 1 }])
        h.transitionData.set({ media: { duration: 400 } })

        const stopOut1 = VideoPlayer.stop(videoUrl, "out1")
        await Promise.resolve()

        const startedOut2 = await VideoPlayer.start(videoUrl, { muted: true }, ["out2"])
        expect(startedOut2).toBe(true)

        await vi.advanceTimersByTimeAsync(500)
        await stopOut1

        const current = get(h.playingVideos)
        expect(current).toHaveLength(1)
        expect(current[0].linkedOutputIds).toEqual(["out2"])
        expect(current[0].audio).not.toBe(audio1)
    })

    it("cancels pending delayMs startPlayback timer when stop() or pause() is called", async () => {
        const videoPath = "/tmp/delayed.mp4"
        h.transitionData.set({ media: { duration: 400 } })

        const startPromise = VideoPlayer.start(videoPath, { hasActiveBg: true, type: "background" }, ["out1"])
        await vi.advanceTimersByTimeAsync(0)
        const started = await startPromise
        expect(started).toBe(true)

        const audio = get(h.playingVideos)[0]?.audio
        expect(audio).toBeDefined()
        expect(audio.play).not.toHaveBeenCalled()

        VideoPlayer.pause(videoPath, "out1")
        await vi.advanceTimersByTimeAsync(500)
        expect(audio.play).not.toHaveBeenCalled()
    })

    it("aborts in-flight async start() if stop() is called while downloading online media", async () => {
        const videoUrl = "https://cdn.pixabay.com/video/slow.mp4"
        let resolveDownload!: (val: string) => void
        h.downloadOnlineMedia.mockImplementationOnce(
            () =>
                new Promise<string>((resolve) => {
                    resolveDownload = resolve
                })
        )

        const startPromise = VideoPlayer.start(videoUrl, { muted: true }, ["out1"])
        await Promise.resolve()

        await VideoPlayer.stop(videoUrl, "out1")
        resolveDownload("/tmp/cached/slow.mp4")

        const started = await startPromise
        expect(started).toBe(false)
        expect(get(h.playingVideos)).toHaveLength(0)
    })
})
