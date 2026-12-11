<script lang="ts">
    import { uid } from "uid"
    import { Main } from "../../../../../types/IPC/Main"
    import { ShowObj } from "../../../../classes/Show"
    import { convertText, getQuickExample, trimNameFromString } from "../../../../converters/txt"
    import { requestMain, sendMain } from "../../../../IPC/main"
    import { activePopup, activeProject, activeShow, categories, drawerTabsData, formatNewShow, quickTextCache, shows, special, splitLines } from "../../../../stores"
    import { newToast } from "../../../../utils/common"
    import { translateText } from "../../../../utils/language"
    import { getNormalizedKey } from "../../../../utils/shortcuts"
    import { customIconsColors } from "../../../../values/customIcons"
    import { clone, sortObject } from "../../../helpers/array"
    import { history } from "../../../helpers/history"
    import { checkName } from "../../../helpers/show"
    import T from "../../../helpers/T.svelte"
    import List from "../../../input/List.svelte"
    import MaterialButton from "../../../inputs/MaterialButton.svelte"
    import MaterialDropdown from "../../../inputs/MaterialDropdown.svelte"
    import MaterialMultiChoice from "../../../inputs/MaterialMultiChoice.svelte"
    import MaterialNumberInput from "../../../inputs/MaterialNumberInput.svelte"
    import MaterialTextarea from "../../../inputs/MaterialTextarea.svelte"
    import MaterialTextInput from "../../../inputs/MaterialTextInput.svelte"
    import MaterialToggleSwitch from "../../../inputs/MaterialToggleSwitch.svelte"
    import WebSearch from "./WebSearch.svelte"

    const changeValue = (e: any, key = "text") => {
        values[key] = e.target?.value || e.detail || ""

        // store text if popup is closed
        quickTextCache.set({ name: values.name, text: values.text })
    }
    let storedCache = $quickTextCache.text.length > 20 || $quickTextCache.fromSearch
    let values = {
        text: storedCache ? $quickTextCache.text : "",
        name: storedCache ? $quickTextCache.name : "",
        origin: ""
    }
    if ($quickTextCache.fromSearch) quickTextCache.set({ name: values.name, text: values.text })

    // CATEGORY

    let cats = [
        // { id: "", name: "—" }, // unlabeled
        ...sortObject(
            Object.keys($categories).map((key: string) => ({
                id: key,
                ...$categories[key]
            })),
            "name"
        ).map((cat) => ({
            id: cat.id,
            name: cat.name,
            icon: cat.icon || "unlabeled",
            iconColor: cat.icon ? customIconsColors[cat.icon] : "#FFFFFF"
        }))
    ]

    let selectedCategory: any = cats[0]
    // get the selected category
    if ($drawerTabsData.shows?.activeSubTab && $categories[$drawerTabsData.shows.activeSubTab]) selectedCategory = cats.find((a) => a.id === $drawerTabsData.shows.activeSubTab)
    // get the category from the active show
    else if ($shows[$activeShow?.id || ""]?.category && $categories[$shows[$activeShow!.id].category!]) selectedCategory = cats.find((a) => a.id === $shows[$activeShow?.id || ""]?.category)
    // set to "Songs" if it exists & nothing else if selected
    else if ($categories.song) selectedCategory = cats.find((a) => a.id === "song")
    // otherwise set to first category
    else if (cats.length > 1) selectedCategory = cats[1]

    // OPTIONS

    const createOptions = [
        { id: "text", name: translateText("create_show.quick_lyrics"), title: translateText("create_show.quick_lyrics_tip [Enter]"), icon: "text" },
        // { id: "clipboard", name: "clipboard", icon: "clipboard" },
        { id: "web", name: translateText("create_show.web"), title: translateText("create_show.search_web [Ctrl+F]"), icon: "search" },
        { id: "youtube", name: "YouTube", title: "YouTube URL", icon: "youtube" },
        { id: "empty", name: translateText("create_show.empty"), title: translateText("new.empty_show [Ctrl+Enter]"), icon: "add" }
    ]
    $: resolvedCreateOptions = clone(createOptions).map((a: any) => {
        if (a.id === "text") a.colored = values.text.length
        if (a.id === "web") a.disabled = !values.name?.trim()

        if (a.id === "empty") {
            if (values.text.length) {
                // don't create empty if there's text
                a.name = translateText("new.show")
                a.title = translateText("new.show [Ctrl+Enter]")
            } else {
                a.name = translateText("create_show.empty")
                a.title = translateText("new.empty_show [Ctrl+Enter]")
            }
        }

        return a
    })

    let selectedOption = ""
    let youtubeUrl = ""
    let submittedYoutubeUrl = ""
    let youtubeSearchSeq = 0

    let geminiReady = false
    let geminiChecked = false
    let showGeminiKeyInput = false
    let geminiKeyInput = ""
    let savingGeminiKey = false

    async function checkGeminiStatus() {
        const status = await requestMain(Main.AI_GET_STATUS, { engineId: "google" })
        geminiReady = !!status?.google?.ready
        geminiChecked = true
    }

    async function saveGeminiKey() {
        const key = geminiKeyInput.trim()
        if (!key || savingGeminiKey) return

        savingGeminiKey = true
        try {
            const valid = await requestMain(Main.AI_SET_KEY, { providerId: "google", key })
            if (!valid) {
                newToast("Invalid Gemini API key")
                return
            }

            geminiReady = true
            geminiChecked = true
            showGeminiKeyInput = false
            geminiKeyInput = ""
            newToast("Gemini API key saved")

            if (submittedYoutubeUrl) youtubeSearchSeq++
        } finally {
            savingGeminiKey = false
        }
    }

    function selectOption(id: string) {
        if (id === "empty") {
            // values.text = ""
            // values.origin = ""
            textToShow()
        } else if (id === "youtube") {
            if (isYouTubeUrl(values.name)) {
                youtubeUrl = values.name.trim()
            }
            selectedOption = "youtube"
            checkGeminiStatus()
        } else {
            selectedOption = id

            // look for existing shows with the same title
            if (values.name && !isYouTubeUrl(values.name)) {
                const exists = Object.values($shows).find((a) => a?.name?.toLowerCase() === values.name.toLowerCase())
                if (exists) newToast("create_show.exists")
            }
        }
    }

    function isYouTubeUrl(value: string): boolean {
        const trimmed = (value || "").trim()
        if (!trimmed) return false

        const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : /^(?:(?:www\.|m\.|music\.)?youtube\.com|(?:www\.)?youtube-nocookie\.com|youtu\.be)\//i.test(trimmed) ? `https://${trimmed}` : ""
        if (!candidate) return false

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

            return /^[A-Za-z0-9_-]{11}$/.test(videoId)
        } catch {
            return false
        }
    }

    function submitYoutubeSearch() {
        const trimmed = youtubeUrl.trim()
        if (!isYouTubeUrl(trimmed)) return
        submittedYoutubeUrl = trimmed
        youtubeSearchSeq++
    }

    // WEB SEARCH

    function updateLyrics(e: any) {
        let data = e.detail || {}
        if (!data.lyrics) {
            if (selectedOption !== "youtube") selectedOption = ""
            return
        }

        // if name is empty, lowercase, or a YouTube URL, replace it
        if (data.title && (!values.name.trim() || values.name.toLowerCase() === values.name || isYouTubeUrl(values.name))) {
            values.name = data.title
        }

        values.text = data.lyrics

        const metadata: string[] = []
        if (data.title) metadata.push(`Title=${data.title}`)
        if (data.artist) metadata.push(`Artist=${data.artist}`)
        if (metadata.length) values.text = `${metadata.join("\n")}\n\n${values.text}`

        if (data.source) values.origin = data.source.toLowerCase()
        youtubeUrl = ""
        submittedYoutubeUrl = ""
        selectedOption = "text"
    }

    // CREATE

    let showMore = false

    function textToShow() {
        let text = values.text
        if (typeof text !== "string") text = ""

        let sections = text.split("\n\n").filter((a) => a.length)

        // let metaData: string = ""
        // if (sections[1] && sections[0]?.split("\n").length < 3) metaData = sections.splice(0, 1)[0]
        let category = selectedCategory?.id?.length ? selectedCategory.id : null

        if (sections.length) {
            convertText({ name: values.name, category, text, origin: values.origin })
        } else {
            let show = new ShowObj(false, category)
            show.name = checkName(values.name)
            const selectedIndex = $activeShow?.index === undefined ? undefined : $activeShow.index + 1
            history({ id: "UPDATE", newData: { data: show, remember: { project: $activeProject, index: selectedIndex } }, location: { page: "show", id: "show" } })
        }

        values = { name: "", text: "", origin: "" }
        quickTextCache.set({ name: "", text: "" })
        activePopup.set(null)
    }

    // SHORTCUTS

    function keydown(e: KeyboardEvent) {
        if (e.shiftKey || e.altKey) return

        const ctrl = e.ctrlKey || e.metaKey

        const ctrlKey = ctrl ? getNormalizedKey(e) : ""
        if (ctrlKey === "f") {
            e.preventDefault()
            if (values.name.trim()) selectOption("web")

            return
        }

        if (e.key === "Enter") {
            if (!ctrl && e.target?.closest?.(".edit") && !document.activeElement?.closest?.("#name")) return

            e.preventDefault()
            if (e.target?.closest?.("button")) return

            if (!ctrl) {
                if (!selectedOption) selectOption(isYouTubeUrl(values.name) ? "web" : "text")
                return
            }

            if (selectedOption === "youtube" || selectedOption === "web") return
            ;(document.activeElement as any)?.blur()
            textToShow()
        }
    }

    function getName(values) {
        if (values.name) return values.name
        // WIP get from "title" metadata
        if (values.text.trim().length) return trimNameFromString(values.text)
        return ""
    }

    function addNewCategory(e: any) {
        const name = e.detail
        const id = uid()
        history({ id: "UPDATE", newData: { data: { name, icon: "song" } }, oldData: { id }, location: { page: "drawer", id: "category_shows" } })

        cats.push({ id, name, icon: "song", iconColor: customIconsColors["song"] })
        cats = cats
        selectedCategory = cats.find((a) => a.id === id)
    }
</script>

<svelte:window on:keydown={keydown} />

{#if !selectedOption}
    <List bottom={20}>
        <MaterialTextInput id="name" label="show.name" autofocus value={values.name} autofill={values.name ? "" : getName(values)} on:input={(e) => changeValue(e, "name")} />
        <MaterialDropdown label="show.category" value={selectedCategory?.id} options={cats.map((a) => ({ label: translateText(a.name || "main.unnamed"), value: a.id, icon: a.icon, iconColor: a.iconColor }))} on:change={(e) => (selectedCategory = cats.find((a) => a.id === e.detail))} addNew="new.category" on:new={addNewCategory} />
    </List>

    <MaterialMultiChoice options={resolvedCreateOptions} on:click={(e) => selectOption(e.detail)} />
{:else}
    <MaterialButton
        class="popup-back"
        icon="back"
        iconSize={1.3}
        title="actions.back"
        on:click={() => {
            selectedOption = ""
            submittedYoutubeUrl = ""
        }}
    />
{/if}

{#if selectedOption === "text"}
    <MaterialButton class="popup-options {showMore ? 'active' : ''}" icon="options" iconSize={1.3} title={showMore ? "actions.close" : "create_show.more_options"} on:click={() => (showMore = !showMore)} white>
        {#if Number($splitLines)}<span class="state">{$splitLines}</span>{/if}
    </MaterialButton>

    <MaterialTextarea label="create_show.quick_lyrics" placeholder={getQuickExample()} value={values.text} autofocus={!values.text} rows={showMore ? 6 : Math.max(6, Math.min(12, values.text.split("\n").length))} on:input={(e) => changeValue(e)} />
    <!-- WIP buttons for paste / format(remove chords, remove empty lines), etc. -->

    {#if showMore}
        <List top={5}>
            <MaterialToggleSwitch label="create_show.auto_groups" checked={$special.autoGroups !== false} defaultValue={true} on:change={(e) => special.set({ ...$special, autoGroups: e.detail })} />
            <MaterialToggleSwitch label="create_show.format_new_show" checked={$formatNewShow} defaultValue={false} on:change={(e) => formatNewShow.set(e.detail)} />
            <MaterialNumberInput label="create_show.split_lines" value={$splitLines} max={100} on:change={(e) => splitLines.set(e.detail)} hideWhenZero />
        </List>
    {/if}

    <MaterialButton on:click={textToShow} variant="contained" title="timer.create [Ctrl+Enter]" disabled={values.text.trim().length === 0} info={getName(values) || translateText("main.unnamed")} style="width: 100%;margin-top: 20px;" icon="add" data-testid="create.show.popup.new.show">
        <T id="timer.create" />
    </MaterialButton>
{:else if selectedOption === "web"}
    <WebSearch query={values.name} on:update={updateLyrics} on:empty={() => (selectedOption = "")} />
{:else if selectedOption === "youtube"}
    <div class="youtube-row">
        <MaterialTextInput
            id="youtube_url"
            label="YouTube URL"
            placeholder="https://www.youtube.com/watch?v=..."
            value={youtubeUrl}
            pasteBtn
            autofocus
            on:input={(e) => (youtubeUrl = e.detail || "")}
            on:keydown={(e) => {
                if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault()
                    submitYoutubeSearch()
                }
            }}
        />
        <MaterialButton class="youtube-search-btn" icon="search" variant="contained" disabled={!isYouTubeUrl(youtubeUrl)} on:click={submitYoutubeSearch}>
            <T id="main.search" />
        </MaterialButton>
    </div>

    {#if geminiChecked && (!geminiReady || showGeminiKeyInput)}
        <div class="gemini-setup">
            <div class="youtube-row" style="margin-bottom: 6px;">
                <MaterialTextInput
                    id="gemini_api_key"
                    label="Gemini API key (for video lyrics)"
                    type="password"
                    value={geminiKeyInput}
                    pasteBtn
                    on:input={(e) => (geminiKeyInput = e.detail || "")}
                    on:keydown={(e) => {
                        if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                            e.preventDefault()
                            saveGeminiKey()
                        }
                    }}
                />
                <MaterialButton class="youtube-search-btn" variant="contained" disabled={!geminiKeyInput.trim() || savingGeminiKey} on:click={saveGeminiKey}>
                    <T id="actions.save" />
                </MaterialButton>
            </div>
            <div class="gemini-meta">
                <span>Needed to read on-screen or sung lyrics directly from YouTube videos.</span>
                <MaterialButton style="padding: 2px 8px;font-size: 0.85em;" on:click={() => sendMain(Main.URL, "https://aistudio.google.com/apikey")}>Get free Gemini API key</MaterialButton>
            </div>
        </div>
    {:else if geminiChecked && geminiReady}
        <div class="gemini-meta" style="margin-bottom: 10px;">
            <span>Gemini AI video lyric extraction ready.</span>
            <MaterialButton style="padding: 2px 8px;font-size: 0.85em;" on:click={() => (showGeminiKeyInput = true)}>Change key</MaterialButton>
        </div>
    {/if}

    {#if submittedYoutubeUrl}
        {#key `${submittedYoutubeUrl}_${youtubeSearchSeq}`}
            <WebSearch query={submittedYoutubeUrl} autoExtract on:update={updateLyrics} on:empty={() => (submittedYoutubeUrl = "")} />
        {/key}
    {/if}
{/if}

<style>
    .youtube-row {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-bottom: 15px;
    }

    .youtube-row :global(.youtube-search-btn) {
        height: 50px;
        flex-shrink: 0;
    }

    .gemini-setup {
        margin-bottom: 12px;
    }

    .gemini-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        font-size: 0.8em;
        opacity: 0.8;
    }
</style>
