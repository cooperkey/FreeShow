<script lang="ts">
    import { createEventDispatcher, onDestroy, onMount } from "svelte"
    import { Main } from "../../../../../types/IPC/Main"
    import type { LyricSearchResult } from "../../../../../types/Main"
    import { requestMain } from "../../../../IPC/main"
    import { special } from "../../../../stores"
    import { newToast } from "../../../../utils/common"
    import { translateText } from "../../../../utils/language"
    import Icon from "../../../helpers/Icon.svelte"
    import T from "../../../helpers/T.svelte"
    import Button from "../../../inputs/Button.svelte"
    import Center from "../../../system/Center.svelte"
    import Loader from "../../Loader.svelte"

    export let query: string
    export let autoExtract = false

    let songs: LyricSearchResult[] | null = null
    let loading = false
    let loadingMessage = ""
    let requestId = 0
    let isDestroyed = false

    onMount(searchLyrics)
    onDestroy(() => {
        isDestroyed = true
    })

    async function searchLyrics() {
        const artist = ""
        const title = (query || "").trim()
        if (!title) {
            newToast("toast.no_name")
            dispatch("empty")
            return
        }

        const currentRequest = ++requestId
        loading = true
        loadingMessage = ""
        songs = null

        const raw = await requestMain(Main.SEARCH_LYRICS, { artist, title }, undefined, 20000)
        if (isDestroyed || currentRequest !== requestId) return

        loading = false
        if (!raw) {
            newToast("empty.search")
            songs = []
            dispatch("empty")
            return
        }

        const data = filterBadArtists(raw)
        songs = data
        if (!data.length) {
            newToast("empty.search")
            dispatch("empty")
            return
        }

        if (autoExtract && data[0]?.source === "YT Video (AI)") {
            getLyrics(data[0])
        }
    }

    async function getLyrics(song: LyricSearchResult) {
        const currentRequest = ++requestId
        loading = true
        loadingMessage = song.source === "YT Video (AI)" ? "Extracting lyrics from YouTube video..." : ""

        const timeout = song.source === "YT Video (AI)" ? 95000 : 20000
        const data = await requestMain(Main.GET_LYRICS, { song }, undefined, timeout)
        if (isDestroyed || currentRequest !== requestId) return

        loading = false
        loadingMessage = ""
        if (!data || data.error) {
            newToast(data?.error || "toast.lyrics_undefined")
            return
        }

        const result = { ...data }
        // filter out songs with bad words
        blockedWords.forEach((eWord) => {
            const word = atob(eWord)
            if (result.lyrics.includes(word)) result.lyrics = ""
        })

        if (!result.lyrics) {
            newToast("toast.lyrics_undefined")
            return
        }

        setValue(result)
        newToast(translateText(`toast.lyrics_copied ${result.source}!`))
    }

    // encode using btoa()
    const blockedWords = ["ZnVjaw==", "Yml0Y2g=", "bmlnZ2E="]
    const blockedArtists = ["R2hvc3Q=", "R2VuZXNpcw==", "QUMvREM=", "RGlzdHVyYmVk", "Qm9iIFJpdmVycw==", "Q2FyeSBBbm4gSGVhcnN0"]

    function filterBadArtists(data: LyricSearchResult[]) {
        return data.filter(
            (a) =>
                !blockedArtists.find((eArtist) => {
                    const artist = atob(eArtist)
                    return a.artist && a.artist === artist
                }) && !($special.blockedArtists || []).includes(a.artist)
        )
    }

    let dispatch = createEventDispatcher()
    function setValue(data: any) {
        dispatch("update", data)
    }

    let tempBlocked: string[] = []
    function blockArtist(artist: string) {
        const undo = tempBlocked.includes(artist)

        special.update((a) => {
            if (!a.blockedArtists) a.blockedArtists = []

            if (undo) {
                const index = a.blockedArtists.indexOf(artist)
                if (index > -1) a.blockedArtists.splice(index, 1)
            } else {
                a.blockedArtists.push(artist)
            }

            return a
        })

        if (undo) {
            tempBlocked.splice(tempBlocked.indexOf(artist), 1)
        } else {
            tempBlocked.push(artist)
        }
        tempBlocked = tempBlocked

        // if (songs) songs = filterBadArtists(songs)
    }
</script>

{#if loading}
    <Center style="overflow: hidden;flex-direction: column;gap: 10px;">
        <Loader />
        {#if loadingMessage}
            <p style="font-size: 0.85em;opacity: 0.75;">{loadingMessage}</p>
        {/if}
    </Center>
{:else if songs !== null}
    <div class="header">
        <Icon id="search" white right />
        <T id="create_show.search_results" />
    </div>

    <div style="max-height: 250px;overflow-y: auto;display: flex;">
        <table class="searchResultTable">
            <thead>
                <tr>
                    <th><T id="show.song" /></th>
                    <th><T id="show.artist" /></th>
                    <th><T id="show.source" /></th>
                </tr>
            </thead>
            <tbody>
                {#if songs.length}
                    {#each songs as song}
                        {@const blocked = tempBlocked.includes(song.artist)}
                        <tr
                            on:click={(e) => {
                                if (e.target?.closest("button") || e.target?.closest("path")) return
                                getLyrics(song)
                            }}
                        >
                            <td class="title">{song.title}</td>
                            <td class="flex-table" style={blocked ? "text-decoration: line-through;" : ""}>
                                {song.artist}
                                {#if song.artist && song.source !== "Hymnary" && !song.source.startsWith("YT")}
                                    <Button title={translateText(blocked ? "actions.undo" : "create_show.block")} style="padding: 2px;" on:click={() => blockArtist(song.artist)}>
                                        <Icon style="opacity: 0.4;" id={blocked ? "undo" : "block"} white />
                                    </Button>
                                {/if}
                            </td>
                            <td>{song.source}</td>
                        </tr>
                    {/each}
                {:else}
                    <tr>
                        <td colspan="3">No songs found</td>
                    </tr>
                {/if}
            </tbody>
        </table>
    </div>
{/if}

<style>
    .header {
        display: flex;
        align-items: center;
        justify-content: center;

        font-size: 0.9em;
        padding: 5px 0;
        background: var(--primary-darkest);
        font-weight: 600;
        opacity: 0.9;
    }

    .searchResultTable {
        flex: 1;
        table-layout: fixed;
        border-spacing: 0;

        background-color: var(--primary-darker);
    }

    .searchResultTable th {
        text-align: start;
        font-size: 0.8em;
        font-weight: bold;
        padding: 2px 10px;
    }

    .searchResultTable td {
        font-size: 0.8em;
        padding: 2px 10px;
        overflow: hidden;
        white-space: noWrap;
    }

    .searchResultTable tbody tr:nth-child(odd) {
        background-color: var(--hover);
    }

    .searchResultTable tbody tr:hover {
        background-color: var(--focus);
        cursor: pointer;
    }

    .searchResultTable td:first-of-type,
    .searchResultTable th:first-of-type {
        width: 60%;
    }
    .searchResultTable td:nth-of-type(2),
    .searchResultTable th:nth-of-type(2) {
        width: 22%;
    }

    .searchResultTable td:nth-of-type(3),
    .searchResultTable th:nth-of-type(3) {
        width: 18%;
    }

    .searchResultTable td.flex-table {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 5px;
        width: 100%;
    }

    .searchResultTable .title {
        font-weight: 600;
        color: var(--secondary);
    }
</style>
