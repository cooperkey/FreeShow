<script lang="ts">
    import { onDestroy } from "svelte"
    import { uid } from "uid"
    import type { ContentProviderId } from "../../../../electron/contentProviders/base/types"
    import { Main } from "../../../../types/IPC/Main"
    import type { ClickEvent, FileFolder } from "../../../../types/Main"
    import { requestMain } from "../../../IPC/main"
    import { addProjectItem } from "../../../converters/project"
    import { activeDrawerTab, activeEdit, activeFocus, activeMediaTagFilter, activePopup, activeShow, audioFolders, cloudSyncData, drawerTabsData, focusMode, isOptimizedMode, labelsDisabled, media, mediaFolders, mediaOptions, openedMediaFolders, outLocked, outputs, popupData, providerConnections, selectAllMedia, selected, sorted, special, styles } from "../../../stores"
    import Icon from "../../helpers/Icon.svelte"
    import T from "../../helpers/T.svelte"
    import { clone, keysToID, sortFilenames } from "../../helpers/array"
    import { splitPath } from "../../helpers/get"
    import { countFolderMediaItems, getExtension, getFileName, getMediaLayerType, getMediaStyle, getMediaType, isMediaExtension, removeExtension } from "../../helpers/media"
    import { getFirstActiveOutput, setOutput } from "../../helpers/output"
    import FloatingInputs from "../../input/FloatingInputs.svelte"
    import MaterialButton from "../../inputs/MaterialButton.svelte"
    import MaterialTextInput from "../../inputs/MaterialTextInput.svelte"
    import MaterialZoom from "../../inputs/MaterialZoom.svelte"
    import { clearBackground, clearSlide } from "../../output/clear"
    import Center from "../../system/Center.svelte"
    import VirtualList from "../VirtualList.svelte"
    import Effects from "../effects/Effects.svelte"
    import BMDStreams from "../live/BMDStreams.svelte"
    import Cameras from "../live/Cameras.svelte"
    import NDIStreams from "../live/NDIStreams.svelte"
    import OMTStreams from "../live/OMTStreams.svelte"
    import Screens from "../live/Screens.svelte"
    import Windows from "../live/Windows.svelte"
    import PlayerVideos from "../player/PlayerVideos.svelte"
    import CLogo from "./CLogo.svelte"
    import Canva from "./Canva.svelte"
    import ContentLibraryBrowser from "./ContentLibraryBrowser.svelte"
    import Folder from "./Folder.svelte"
    import Media from "./MediaCard.svelte"
    import MediaGrid from "./MediaGrid.svelte"
    import { loadFromPexels } from "./pexels"
    import { loadFromPixabay, type PixabayVideoType } from "./pixabay"
    import { loadFromUnsplash } from "./unsplash"

    export let active: string | null
    export let searchValue = ""
    export let streams: MediaStream[] = []

    const setView = (v: any) => mediaOptions.update((a) => ({ ...a, view: v }))

    let prevActiveSubTab = active
    $: if (active !== prevActiveSubTab) {
        if (active !== "online") setView("all")
        if (prevActiveSubTab) {
            openedMediaFolders.update((a) => {
                delete a[prevActiveSubTab!]
                return a
            })
        }
        prevActiveSubTab = active
    }

    // type File = { path: string; favourite: boolean; name: string; extension: string; audio: boolean; folder?: boolean; stat?: any }
    // let files: File[] = []

    let specialTabs = ["online", "inputs"]
    $: isProviderSection = contentProviders.some((p) => p.providerId === active)
    $: notFolders = ["all", ...specialTabs, ...contentProviders.map((p) => p.providerId)]
    $: isLocalFolder = !!(active && $mediaFolders[active])
    $: rootPath = isLocalFolder ? $mediaFolders[active!]?.path || "" : ""

    let path = ""
    let prevActiveFolder = ""
    $: if (active !== prevActiveFolder || rootPath) {
        prevActiveFolder = active || ""
        if (!isLocalFolder) {
            path = ""
        } else {
            const saved = active ? $openedMediaFolders[active] : ""
            path = saved && rootPath && saved.startsWith(rootPath) ? saved : rootPath
        }
    }

    $: if (isLocalFolder && active) {
        openedMediaFolders.update((a) => {
            if (path && rootPath && path !== rootPath && path.startsWith(rootPath)) a[active!] = path
            else if (a[active!]) delete a[active!]
            return a
        })
    }

    $: folderName = active === "all" ? "category.all" : active === "favourites" ? "category.favourites" : rootPath === path ? (active !== null ? $mediaFolders[active]?.name || "" : "") : splitPath(path).name

    const onlineMediaTabs = ["pixabay", "motion", "pexels", "unsplash"]
    const motionFilterChips = ["abstract", "worship", "particles", "clouds", "light", "stars", "nature", "waves"]
    let motionVideoType: PixabayVideoType = "animation"
    let onlineFilterChip = ""
    let onlinePage = 1
    let onlineHasMore = false
    let onlineLoading = false
    let pexelsError: "missing_key" | "unauthorized" | "error" | "" = ""
    let pexelsApiKeyInput = $special.pexelsApiKey || ""
    let showPexelsKeyEditor = false
    let onlineDebounceTimer: ReturnType<typeof setTimeout> | null = null
    let onlineRequestSeq = 0

    onDestroy(() => {
        if (onlineDebounceTimer) clearTimeout(onlineDebounceTimer)
    })

    function savePexelsApiKey() {
        const key = pexelsApiKeyInput.trim()
        special.update((a) => ({ ...a, pexelsApiKey: key }))
        showPexelsKeyEditor = false
        pexelsError = ""
    }

    function toggleFilterChip(chip: string) {
        onlineFilterChip = onlineFilterChip === chip ? "" : chip
    }

    function scheduleOnlineLoad(immediate = false) {
        if (onlineDebounceTimer) {
            clearTimeout(onlineDebounceTimer)
            onlineDebounceTimer = null
        }

        if (immediate) {
            loadFilesAsync(1, false)
            return
        }

        onlineDebounceTimer = setTimeout(() => {
            onlineDebounceTimer = null
            loadFilesAsync(1, false)
        }, 350)
    }

    async function loadFilesAsync(targetPage = 1, append = false) {
        if (active !== "online" || !onlineMediaTabs.includes(onlineTab) || activeView === "folder") return

        const reqSeq = ++onlineRequestSeq
        onlineLoading = true
        if (!append) {
            pexelsError = ""
            searchedFiles = []
        }

        const queryText = searchValue.trim() || onlineFilterChip
        let onlineFiles: any[] = []
        let hasMore = false

        if (onlineTab === "pixabay") {
            const perPage = 40
            onlineFiles = await loadFromPixabay(queryText || "landscape", activeView === "video", { page: targetPage, perPage })
            hasMore = onlineFiles.length >= perPage
        } else if (onlineTab === "motion") {
            const perPage = 40
            const motionQuery = queryText || "abstract background"
            onlineFiles = await loadFromPixabay(motionQuery, true, { videoType: motionVideoType, category: "backgrounds", page: targetPage, perPage })
            hasMore = onlineFiles.length >= perPage
        } else if (onlineTab === "pexels") {
            const perPage = 30
            const res = await loadFromPexels(queryText, $special.pexelsApiKey || "", { page: targetPage, perPage })
            if (reqSeq !== onlineRequestSeq) return
            pexelsError = res.error || ""
            onlineFiles = res.items
            hasMore = res.hasMore
        } else if (onlineTab === "unsplash") {
            onlineFiles = await loadFromUnsplash(queryText || "landscape")
            hasMore = false
        }

        if (reqSeq !== onlineRequestSeq) return

        onlineLoading = false
        onlinePage = targetPage
        onlineHasMore = hasMore

        if (append) {
            const existingPaths = new Set(searchedFiles.map((f) => f.path))
            const nextFiles = onlineFiles.filter((f) => !existingPaths.has(f.path))
            filteredFiles = [...filteredFiles, ...nextFiles]
            searchedFiles = clone(filteredFiles)
        } else {
            filteredFiles = clone(onlineFiles)
            searchedFiles = clone(onlineFiles)
            scrollElem?.scrollTo(0, 0)
        }

        hightlightActive()
    }

    const getItemType = (item: any) => getMediaType(item.extension || getExtension(item.path) || getExtension(item.name))

    function setSubSubTab(id: string) {
        const currentActive = active
        if (!currentActive) return

        drawerTabsData.update((a) => {
            if (!a.media) a.media = { enabled: true, activeSubTab: currentActive }
            if (!a.media.openedSubSubTab) a.media.openedSubSubTab = {}
            a.media.openedSubSubTab[currentActive] = id
            return a
        })

        if (active === "inputs") {
            inputsTab = id
        } else if (active === "online") {
            onlineTab = id
            onlineFilterChip = ""
            onlinePage = 1
            onlineHasMore = false
            pexelsError = ""
            showPexelsKeyEditor = false
            setView(id === "motion" || id === "pexels" ? "video" : "image")
        }
    }

    // Content providers with libraries, and are currently connected
    let contentProviders: { providerId: ContentProviderId; displayName: string; hasContentLibrary: boolean }[] = []
    $: if ($providerConnections) getProviders()
    function getProviders() {
        requestMain(Main.GET_CONTENT_PROVIDERS).then((allProviders) => {
            if (!allProviders) return
            contentProviders = allProviders.filter((p) => p.hasContentLibrary && $providerConnections[p.providerId])
        })
    }

    $: activeProviderId = (isProviderSection && active ? active : null) as ContentProviderId | null

    $: currentOutput = getFirstActiveOutput($outputs)

    let inputsTab = $drawerTabsData.media?.openedSubSubTab?.cameras || "cameras"
    function clickInput(e: any, item: any, type: string) {
        if ($outLocked || e.ctrlKey || e.metaKey) return
        if (currentOutput?.out?.background?.id === item.id) clearBackground()
        else setOutput("background", { name: item.name, id: item.id, cameraGroup: item.group || item.cameraGroup, type })
    }

    const onlineTabs = ["website", "youtube", "vimeo"]
    let onlineTab = $drawerTabsData.media?.openedSubSubTab?.online || "website"
    let prevOnlineSearchValue = searchValue
    let prevOnlineTriggerKey = ""
    $: if (active === "online" && onlineMediaTabs.includes(onlineTab) && activeView !== "folder") {
        const triggerKey = `${onlineTab}|${activeView}|${motionVideoType}|${onlineFilterChip}|${$special.pexelsApiKey || ""}|${searchValue}`
        if (triggerKey !== prevOnlineTriggerKey) {
            const isSearchChange = searchValue !== prevOnlineSearchValue
            prevOnlineTriggerKey = triggerKey
            prevOnlineSearchValue = searchValue
            onlinePage = 1
            scheduleOnlineLoad(!isSearchChange)
        }
    } else if (active !== "online" || !onlineMediaTabs.includes(onlineTab)) {
        prevOnlineTriggerKey = ""
        if (onlineDebounceTimer) {
            clearTimeout(onlineDebounceTimer)
            onlineDebounceTimer = null
        }
    }

    let prevActive: null | string = null
    let prevTab = ""
    $: if (active || path) updateContent()
    function updateContent() {
        if (prevActive === "online" && active !== "online") setView("all")
        if (active !== "online") prevTab = ""

        if (active === "online") {
            if (onlineTab !== prevTab) setView(onlineTab === "motion" || onlineTab === "pexels" ? "video" : "image")
            prevTab = onlineTab

            prevActive = active
        } else if (active === "favourites") {
            prevActive = active

            allRelevantFiles = keysToID($media)
                .filter((a) => a.favourite === true && a.audio !== true)
                .map((a) => {
                    return { isFolder: false, path: a.id, name: getFileName(a.id), stats: {} as any }
                })

            openFolder("favourites")
        } else if (active === "all") {
            if (active === prevActive) return
            prevActive = active

            requestFiles(Object.values($mediaFolders).map((a) => a.path!))
        } else if (path?.length) {
            if (path === prevActive) return
            prevActive = path

            requestFiles(path, 0, true)
        } else {
            // screens && cameras
            prevActive = active
        }
    }

    let hasAudio = { count: 0, exists: false }
    function openAudioFolder() {
        const tabId = keysToID($audioFolders).find((a) => a.path === path)?.id
        if (!tabId) return

        drawerTabsData.update((a) => {
            if (!a.audio) a.audio = { enabled: true, activeSubTab: tabId }
            else a.audio.activeSubTab = tabId
            return a
        })
        activeDrawerTab.set("audio")
    }
    function createAudioFolder() {
        audioFolders.update((a) => {
            a[uid()] = { name: getFileName(path), icon: "folder", path }
            return a
        })

        openAudioFolder()
    }

    let foldersList: FileFolder[] = []
    let filesList: FileFolder[] = []
    let allRelevantFiles: FileFolder[] = []

    let requesting = 0
    let currentDepth = 0
    async function requestFiles(path: string | string[], depth: number = 0, captureFolderContent: boolean = false) {
        if (!path) return

        currentDepth = depth

        if ($isOptimizedMode || $mediaOptions.mode !== "grid") {
            // depth = 0
            captureFolderContent = false
        }

        requesting++
        let currentRequest = requesting
        const data = await requestMain(Main.READ_FOLDER, { path, depth, captureFolderContent })
        if (!data || requesting !== currentRequest) return

        // check if there's any audio files that the user might want to find
        if (!Array.isArray(path)) {
            const count = countFolderMediaItems(path, Object.values(data))
            const audioFolderExists = !!Object.values($audioFolders).find((a) => a.path === path)
            // only show if existing or more than half are audio files
            if (count.audio && (audioFolderExists || count.audio * 2 > count.video + count.image)) {
                hasAudio = { count: count.audio, exists: audioFolderExists }
            } else {
                hasAudio = { count: 0, exists: false }
            }
        }

        allRelevantFiles = Object.values(data).filter((a) => {
            // remove folders with no content
            if (a.isFolder) return !a.noMedia && a.files.length > 0
            // only image/video files
            return isMediaExtension(getExtension(a.name))
        })

        if ($cloudSyncData.enabled && $special.cloudSyncMediaFolder) {
            const mediaFolderPath = await requestMain(Main.GET_MEDIA_FOLDER_PATH)
            if (path === mediaFolderPath) {
                allRelevantFiles.map((a) => {
                    // remove folderId suffix
                    if (a.name.includes("_")) a.name = a.name.slice(0, a.name.lastIndexOf("_"))
                    return a
                })
            }
        }

        openFolder(active === "all" ? "all" : (path as string))
    }

    function openFolder(path: string) {
        if (path === "all" || path === "favourites") {
            foldersList = []
            filesList = allRelevantFiles.filter((a) => !a.isFolder)

            filterFiles()
            return
        }

        if (searchValue.length > 1) {
            foldersList = allRelevantFiles.filter((a) => a.isFolder)
            filesList = allRelevantFiles.filter((a) => !a.isFolder)

            filterFiles()
            return
        }

        const folder = allRelevantFiles.find((a) => a.isFolder && a.path === path)
        if (!folder) return

        foldersList = allRelevantFiles.filter((a) => a.isFolder && (folder as any).files.includes(a.path))
        filesList = allRelevantFiles.filter((a) => !a.isFolder && (folder as any).files.includes(a.path))

        filterFiles()
    }

    let scrollElem: HTMLElement | undefined

    // arrow selector
    let activeFile: null | number = null
    $: mediaFilesOnly = searchedFiles.filter((a) => !a.isFolder)
    function hightlightActive() {
        if (!Array.isArray(mediaFilesOnly)) return
        const activeShowPath = $activeShow?.type === "image" || $activeShow?.type === "video" ? $activeShow?.id : ""
        const index = mediaFilesOnly.findIndex((a) => a.path === activeShowPath)
        activeFile = index < 0 ? null : index
    }

    $: showUpdate($activeShow)
    function showUpdate(a) {
        if (a?.type !== "video" && a?.type !== "image") activeFile = null
    }

    // filter files
    $: activeView = $mediaOptions.view || "all"
    $: if (activeView || $activeMediaTagFilter || $sorted) filterFiles()
    $: if (searchValue !== undefined) filterSearch()

    let filteredFiles: FileFolder[] = []
    function filterFiles() {
        if (active === "online" || active === "inputs" || isProviderSection) return

        let localFilteredFiles: FileFolder[] = clone(filesList)

        // filter by tag
        if ($activeMediaTagFilter.length) {
            localFilteredFiles = localFilteredFiles.filter((a) => $media[a.path]?.tags?.length && !$activeMediaTagFilter.find((tagId) => !$media[a.path].tags!.includes(tagId)))
        }

        // filter by type
        if (activeView === "folder") {
            localFilteredFiles = clone(foldersList)
        } else if (activeView !== "all") {
            localFilteredFiles = localFilteredFiles.filter((a) => activeView === getMediaType(getExtension(a.name)))
        }

        // reset arrow selector
        hightlightActive()

        // sort
        let sortType = $sorted.media?.type || "name"
        if (sortType === "name") localFilteredFiles = sortFilenames(localFilteredFiles)
        else if (sortType === "name_des") localFilteredFiles = localFilteredFiles.reverse()
        else if (sortType === "created") localFilteredFiles = localFilteredFiles.sort((a, b) => (a.isFolder || b.isFolder ? 1 : b.stats.birthtimeMs - a.stats.birthtimeMs))
        else if (sortType === "modified") localFilteredFiles = localFilteredFiles.sort((a, b) => (a.isFolder || b.isFolder ? 1 : b.stats.mtimeMs - a.stats.mtimeMs))

        // append folders
        if (activeView === "all") {
            localFilteredFiles = [...sortFilenames(foldersList), ...localFilteredFiles]
        }

        filteredFiles = clone(localFilteredFiles)
        if (searchValue.length < 2) searchedFiles = clone(filteredFiles)
        else filterSearch()

        // scroll to top
        scrollElem?.scrollTo(0, 0)
    }

    // search
    const filter = (s: string) => s.toLowerCase().replace(/[.,\/#!?$%\^&\*;:{}=\-_`~() ]/g, "")
    let searchFilterActive = false
    let searchedFiles: FileFolder[] = []
    async function filterSearch() {
        if (active === "online" || active === "inputs" || isProviderSection) return
        if (searchFilterActive) return
        searchFilterActive = true

        if (searchValue.length === 1) {
            searchFilterActive = false
            return
        }
        if (searchValue.length < 2) {
            if (active !== "all" && active !== "favourites") requestFiles(path, 0, true)
            else searchedFiles = clone(filteredFiles)
            searchFilterActive = false
            return
        }

        if (active !== "all" && active !== "favourites" && currentDepth < 5) {
            await requestFiles(path, 5)
        }

        searchedFiles = clone(filteredFiles).filter((a) => filter(a.name).includes(filter(searchValue)))

        // scroll to top
        document.querySelector("svelte-virtual-list-viewport")?.scrollTo(0, 0)

        searchFilterActive = false
    }

    $: fileCount = mediaFilesOnly.length
    const shortcuts = {
        ArrowRight: () => {
            if (activeFile === null || activeFile < fileCount - 1) activeFile = activeFile === null ? 0 : activeFile + 1
        },
        ArrowLeft: () => {
            if (activeFile === null || activeFile > 0) activeFile = activeFile === null ? fileCount - 1 : activeFile - 1
        },
        Backspace: () => {
            if (rootPath === path) return
            goBack()
        },
        // macOS workaround as it mostly ignores the M4/M5 mouse buttons
        // special programs can be used to map these buttons to the following keyboard keys
        "[": () => goBack(),
        "]": () => goForward()
    }

    $: if (activeFile !== null) selectMedia()
    function selectMedia() {
        if (activeFile === null) return

        let path = mediaFilesOnly[activeFile]?.path || ""
        if (!path) return

        activeEdit.set({ id: path, type: "media", items: [] })
        let name = removeExtension(getFileName(path))
        let type = getMediaType(getExtension(path))

        if ($focusMode) activeFocus.set({ id: path, type })
        else activeShow.set({ id: path, name, type })
    }

    function keydown(e: KeyboardEvent) {
        if (!fileCount) return

        if (e.key === "Enter" && searchValue.length > 1 && e.target?.closest(".search")) {
            // let file = mediaFilesOnly[0] // not updating
            let file = searchedFiles.filter((a) => !a.isFolder)[0]
            if (!file) return

            // play
            if (e.ctrlKey || e.metaKey) {
                const currentOutput = getFirstActiveOutput()
                const outputStyle = $styles[currentOutput?.style || ""]
                const mediaStyle = getMediaStyle($media[file.path], outputStyle)

                const videoType = getMediaLayerType(file.path, mediaStyle)

                const ignoreLayer = videoType === "foreground"
                if (ignoreLayer) clearSlide(true)

                const type = getMediaType((file as any).extension || getExtension(file.path) || getExtension(file.name))
                setOutput("background", { path: file.path, ...mediaStyle, type, loop: false, muted: false, ignoreLayer })
                return
            }

            // add to project
            const data = { id: file.path, name: file.name, type: getMediaType((file as any).extension || getExtension(file.path) || getExtension(file.name)) }
            addProjectItem(data)

            activeFile = searchedFiles.findIndex((a) => a.path === file.path)
            if (activeFile < 0) activeFile = null
            return
        }

        if (e.target?.closest?.("input") || e.target?.closest?.(".edit") || $activeEdit.items.length) return

        if ((e.ctrlKey || e.metaKey) && shortcuts[e.key]) {
            // e.preventDefault()
            shortcuts[e.key]()
        }
    }

    function mousepress(e: MouseEvent) {
        if (e.button === 3) goBack()
        else if (e.button === 4) goForward()
    }

    let lastPaths: string[] = []
    function goForward() {
        if (lastPaths.length) {
            path = lastPaths.pop() || rootPath
            lastPaths = lastPaths.filter((a) => a.includes(path))
        }
    }

    function goBack(e?: ClickEvent) {
        if (e?.detail.ctrl) {
            lastPaths.push(path)
            path = rootPath
            return
        }

        const lastSlash = path.lastIndexOf("\\") > -1 ? path.lastIndexOf("\\") : path.lastIndexOf("/")
        const folder = path.slice(0, lastSlash)

        lastPaths.push(path)

        path = folder.length > rootPath.length ? folder || rootPath : rootPath
    }

    const slidesViews: any = { grid: "list", list: "grid" }
    // const nextActiveView = { all: "image", folder: "image", image: "video", video: "all" } // all: "folder"
    $: if (notFolders.includes(active || "") && activeView === "folder") setView(active === "online" && (onlineTab === "motion" || onlineTab === "pexels") ? "video" : "image")

    // select all
    $: if ($selectAllMedia) selectAll()
    function selectAll() {
        let data = searchedFiles
            .filter((a) => !a.isFolder)
            .map((file) => {
                let type = getMediaType((file as any).extension || getExtension(file.path) || getExtension(file.name))
                return { name: file.name, path: file.path, type, contentProvider: false }
            })

        selected.set({ id: "media", data })
        selectAllMedia.set(false)
    }

    $: pathString = path.replace(rootPath, "").replace(folderName, "").replaceAll("\\", "/").split("/").filter(Boolean).join("/")
</script>

<svelte:window on:keydown={keydown} on:mouseup={mousepress} />

<!-- TABS -->

{#if active === "inputs"}
    <div class="tabs">
        <MaterialButton style="flex: 1;" isActive={inputsTab === "cameras"} on:click={() => setSubSubTab("cameras")}>
            <Icon size={1.2} id="camera" white />
            <p><T id="live.cameras" /></p>
        </MaterialButton>
        <MaterialButton style="flex: 1;" isActive={inputsTab === "screens"} on:click={() => setSubSubTab("screens")}>
            <Icon size={1.2} id="screen" white />
            <p><T id="live.screens" /></p>
        </MaterialButton>
        <!-- <MaterialButton style="flex: 1;" isActive={inputsTab === "windows"} on:click={() => setSubSubTab("windows")}>
            <Icon size={1.2} id="window" white />
            <p><T id="live.windows" /></p>
        </MaterialButton> -->
        <MaterialButton style="flex: 1;" isActive={inputsTab === "ndi"} on:click={() => setSubSubTab("ndi")}>
            <Icon size={1.1} id="ndi" white />
            <p>NDI</p>
        </MaterialButton>
        <MaterialButton style="flex: 1;" isActive={inputsTab === "omt"} on:click={() => setSubSubTab("omt")}>
            <Icon size={1.2} id="omt" white />
            <p>OMT</p>
        </MaterialButton>
        <MaterialButton style="flex: 1;" isActive={inputsTab === "blackmagic"} on:click={() => setSubSubTab("blackmagic")}>
            <Icon size={1.2} id="blackmagic" white />
            <p>Blackmagic</p>
        </MaterialButton>
    </div>
{:else if active === "online"}
    <div class="tabs">
        <MaterialButton style="flex: 1;" isActive={onlineTab === "website"} on:click={() => setSubSubTab("website")}>
            <Icon size={1.2} id="web" white />
            <p><T id="items.web" /></p>
        </MaterialButton>
        <MaterialButton style="flex: 1;" isActive={onlineTab === "youtube"} on:click={() => setSubSubTab("youtube")}>
            <Icon style={onlineTab === "youtube" ? "fill: #ff0000" : ""} size={1.2} id="youtube" white />
            <p>YouTube</p>
        </MaterialButton>
        <MaterialButton style="flex: 1;" isActive={onlineTab === "vimeo"} on:click={() => setSubSubTab("vimeo")}>
            <Icon style={onlineTab === "vimeo" ? "fill: #17d5ff" : ""} size={1.2} id="vimeo" white />
            <p>Vimeo</p>
        </MaterialButton>
        <MaterialButton style="flex: 1;" isActive={onlineTab === "motion"} on:click={() => setSubSubTab("motion")}>
            <Icon style={onlineTab === "motion" ? "fill: #00ab6b" : ""} size={1.2} id="video" white />
            <p>Motion</p>
        </MaterialButton>
        <MaterialButton style="flex: 1;" isActive={onlineTab === "pexels"} on:click={() => setSubSubTab("pexels")}>
            <Icon style={onlineTab === "pexels" ? "fill: #05a081" : ""} size={1.2} id="movie" white />
            <p>Pexels</p>
        </MaterialButton>
        <MaterialButton style="flex: 1;" isActive={onlineTab === "pixabay"} on:click={() => setSubSubTab("pixabay")}>
            <Icon style={onlineTab === "pixabay" ? "fill: #00ab6b" : ""} size={1.2} id="pixabay" box={48} white />
            <p>Pixabay</p>
        </MaterialButton>
        <MaterialButton style="flex: 1;" isActive={onlineTab === "unsplash"} on:click={() => setSubSubTab("unsplash")}>
            <!-- #111111 -->
            <Icon style={onlineTab === "unsplash" ? "fill: #bbbbbb" : ""} size={1.2} id="unsplash" white />
            <p>Unsplash</p>
        </MaterialButton>
        <MaterialButton style="flex: 1;" isActive={onlineTab === "canva"} on:click={() => setSubSubTab("canva")}>
            {#if onlineTab === "canva"}
                <CLogo />
            {:else}
                <Icon size={1.2} id="canva" white />
            {/if}
            <p>Canva</p>
        </MaterialButton>
        <MaterialButton style="flex: 1;" isActive={onlineTab === "effects"} on:click={() => setSubSubTab("effects")}>
            <Icon size={1.2} id="effect" white />
            <p><T id="tabs.effects" /></p>
        </MaterialButton>
    </div>

    {#if onlineTab === "motion" || (onlineTab === "pexels" && $special.pexelsApiKey && !pexelsError && !showPexelsKeyEditor)}
        <div class="online-filters">
            {#if onlineTab === "motion"}
                <div class="chip-group">
                    <MaterialButton isActive={motionVideoType === "animation"} on:click={() => (motionVideoType = "animation")}>Animation</MaterialButton>
                    <MaterialButton isActive={motionVideoType === "all"} on:click={() => (motionVideoType = "all")}>All</MaterialButton>
                </div>
                <div class="chip-divider"></div>
            {/if}

            <div class="chip-group">
                {#each motionFilterChips as chip}
                    <MaterialButton isActive={onlineFilterChip === chip} on:click={() => toggleFilterChip(chip)}>{chip}</MaterialButton>
                {/each}
            </div>

            {#if onlineTab === "pexels"}
                <MaterialButton
                    style="margin-inline-start: auto;"
                    title="settings.api_key"
                    on:click={() => {
                        pexelsApiKeyInput = $special.pexelsApiKey || ""
                        showPexelsKeyEditor = true
                    }}
                >
                    <Icon size={1} id="settings" white />
                    <p>API Key</p>
                </MaterialButton>
            {/if}
        </div>
    {/if}
{/if}

<!-- MAIN -->

<div class="scroll" style="flex: 1;overflow-y: auto;" bind:this={scrollElem}>
    <div class="grid" class:list={$mediaOptions.mode === "list"} style="height: 100%;">
        {#if isProviderSection && activeProviderId}
            <ContentLibraryBrowser providerId={activeProviderId} columns={$mediaOptions.columns} {searchValue} />
        {:else if active === "online" && onlineTabs.includes(onlineTab)}
            <div class="gridgap context #player">
                <PlayerVideos active={onlineTab} {searchValue} />
            </div>
        {:else if active === "online" && onlineTab === "canva"}
            <Canva {searchValue} />
        {:else if active === "online" && onlineTab === "effects"}
            <Effects {searchValue} />
        {:else if active === "online" && onlineTab === "pexels" && (!$special.pexelsApiKey || pexelsError === "missing_key" || pexelsError === "unauthorized" || showPexelsKeyEditor)}
            <Center>
                <div class="pexels-setup">
                    <h3>Pexels Videos</h3>
                    {#if pexelsError === "unauthorized"}
                        <p class="pexels-error">Invalid or unauthorized Pexels API key. Check your key and try again.</p>
                    {:else}
                        <p class="pexels-hint">Enter a free Pexels API key (from pexels.com/api) to search HD motion &amp; stock video backgrounds.</p>
                    {/if}
                    <div class="pexels-input-row">
                        <MaterialTextInput label="Pexels API Key" type="password" value={pexelsApiKeyInput} on:input={(e) => (pexelsApiKeyInput = e.detail)} on:change={savePexelsApiKey} />
                        <MaterialButton variant="contained" on:click={savePexelsApiKey}>
                            <T id="actions.save" />
                        </MaterialButton>
                        {#if showPexelsKeyEditor && $special.pexelsApiKey}
                            <MaterialButton on:click={() => (showPexelsKeyEditor = false)}>
                                <T id="actions.cancel" />
                            </MaterialButton>
                        {/if}
                    </div>
                </div>
            </Center>
        {:else if active === "inputs"}
            <div class="gridgap">
                {#if inputsTab === "cameras"}
                    <Cameras on:click={({ detail }) => clickInput(detail.event, detail.cam, "camera")} />
                {:else if inputsTab === "screens"}
                    <Screens bind:streams on:click={({ detail }) => clickInput(detail.event, detail.screen, "screen")} />
                    <div style="width: 100%;height: 10px;" />
                    <Windows bind:streams {searchValue} on:click={({ detail }) => clickInput(detail.event, detail.screen, "screen")} />
                {:else if inputsTab === "ndi"}
                    <NDIStreams on:click={({ detail }) => clickInput(detail.event, detail.screen, "ndi")} />
                {:else if inputsTab === "omt"}
                    <OMTStreams on:click={({ detail }) => clickInput(detail.event, detail.screen, "omt")} />
                {:else if inputsTab === "blackmagic"}
                    <BMDStreams on:click={({ detail }) => clickInput(detail.event, detail.screen, "blackmagic")} />
                {/if}
            </div>
        {:else if searchedFiles.length}
            <div class="context #media" style="display: contents;">
                {#key searchedFiles}
                    {#if $mediaOptions.mode === "grid"}
                        <MediaGrid items={searchedFiles} columns={$mediaOptions.columns} let:item>
                            {#if item.isFolder}
                                <Folder
                                    name={item.name}
                                    path={item.path}
                                    mode={$mediaOptions.mode}
                                    previewPaths={item.files
                                        .map((path) => allRelevantFiles.find((a) => a.path === path)?.thumbnailPath)
                                        .filter(Boolean)
                                        .slice(0, 4)}
                                    folderFilesCount={countFolderMediaItems(item.path, allRelevantFiles)}
                                    on:open={(e) => (path = e.detail)}
                                />
                            {:else}
                                <Media credits={item.credits || {}} name={item.name || ""} path={item.path} thumbnailPath={item.previewUrl || item.thumbnailPath} loadFullImage={$mediaOptions.columns < 3} type={getItemType(item)} shiftRange={mediaFilesOnly.map((a) => ({ ...a, type: getItemType(a), name: removeExtension(a.name) }))} {active} />
                            {/if}
                        </MediaGrid>
                    {:else}
                        <VirtualList items={searchedFiles} let:item={file}>
                            {#if file.isFolder}
                                <Folder name={file.name} path={file.path} mode={$mediaOptions.mode} on:open={(e) => (path = e.detail)} />
                            {:else}
                                <Media credits={file.credits || {}} thumbnail={$mediaOptions.mode !== "list"} name={file.name || ""} path={file.path} thumbnailPath={file.previewUrl || file.thumbnailPath} loadFullImage={$mediaOptions.columns < 3} type={getItemType(file)} shiftRange={mediaFilesOnly.map((a) => ({ ...a, type: getItemType(a), name: removeExtension(a.name) }))} {active} />
                            {/if}
                        </VirtualList>
                    {/if}
                {/key}

                {#if active === "online" && (onlineTab === "motion" || onlineTab === "pixabay" || onlineTab === "pexels") && onlineHasMore}
                    <div class="load-more">
                        <MaterialButton variant="outlined" disabled={onlineLoading} on:click={() => loadFilesAsync(onlinePage + 1, true)}>
                            {onlineLoading ? "..." : "Load more"}
                        </MaterialButton>
                    </div>
                {/if}
            </div>
        {:else}
            <div class={specialTabs.includes(active || "") ? "" : "context #media"} style="display: contents;">
                <Center style="opacity: 0.2;">
                    <Icon id="noImage" size={5} white />
                </Center>
            </div>
        {/if}
    </div>
</div>

<!-- NAV -->

{#if isProviderSection}
    <FloatingInputs onlyOne>
        <MaterialZoom columns={$mediaOptions.columns} defaultValue={5} on:change={(e) => mediaOptions.set({ ...$mediaOptions, columns: e.detail })} />
    </FloatingInputs>
{:else if active === "online"}
    {#if onlineTabs.includes(onlineTab)}
        <FloatingInputs onlyOne>
            <MaterialButton
                title="groups.toggle_global_group"
                on:click={() => {
                    popupData.set({ active: onlineTab })
                    activePopup.set("create_online")
                }}
            >
                <Icon id="add" />
                {#if !$labelsDisabled}<T id="settings.add" />{/if}
            </MaterialButton>
        </FloatingInputs>
    {:else if onlineTab !== "effects" && (onlineTab !== "canva" || $providerConnections.canva)}
        <FloatingInputs>
            {#if onlineTab === "pixabay"}
                <MaterialButton title="media.image" on:click={() => setView("image")}>
                    <Icon size={1.2} id="image" white={activeView === "video"} />
                </MaterialButton>
                <MaterialButton title="media.video" on:click={() => setView("video")}>
                    <Icon size={1.2} id="video" white={activeView !== "video"} />
                </MaterialButton>

                <div class="divider"></div>
            {/if}

            <MaterialButton
                on:click={() =>
                    mediaOptions.update((a) => {
                        a.mode = slidesViews[$mediaOptions.mode]
                        return a
                    })}
                title="show.{$mediaOptions.mode}"
            >
                <Icon size={1.3} id={$mediaOptions.mode} white />
            </MaterialButton>
        </FloatingInputs>
    {/if}

    <MaterialZoom hidden columns={$mediaOptions.columns} defaultValue={5} on:change={(e) => mediaOptions.set({ ...$mediaOptions, columns: e.detail })} />
{:else if active === "inputs"}
    <!-- nothing -->

    <MaterialZoom hidden columns={$mediaOptions.columns} defaultValue={5} on:change={(e) => mediaOptions.set({ ...$mediaOptions, columns: e.detail })} />
{:else}
    {#if active !== "all" && active !== "favourites"}
        {#if rootPath !== path}
            <FloatingInputs side="left">
                <MaterialButton disabled={rootPath === path} title="actions.back" on:click={goBack}>
                    <Icon id="back" white />
                </MaterialButton>

                <div class="divider"></div>

                <p style="opacity: 0.8;display: flex;align-items: center;padding: 0 15px;">
                    <span style="opacity: 0.3;font-size: 0.9em;max-width: 500px;overflow: hidden;direction: rtl;">{pathString ? "/" : ""}{pathString}</span>
                    {folderName}

                    {#if fileCount && rootPath !== path}
                        <span style="opacity: 0.5;font-size: 0.9em;margin-inline-start: 10px;">{fileCount}</span>
                    {/if}
                </p>
            </FloatingInputs>
        {:else if hasAudio.count}
            <FloatingInputs side="left" onlyOne>
                <MaterialButton on:click={hasAudio.exists ? openAudioFolder : createAudioFolder}>
                    <Icon id="autofill" gradient />
                    <p>
                        <T id="audio.{hasAudio.exists ? 'open_audio_folder' : 'create_audio_folder'}" />
                        <span style="opacity: 0.5;font-size: 0.8em;margin-left: 5px;">{hasAudio.count}</span>
                    </p>
                </MaterialButton>
            </FloatingInputs>
        {/if}
    {/if}

    <FloatingInputs>
        <!-- {#if open}
            <MaterialButton title="media.{activeView}" on:click={() => setView(nextActiveView[activeView])}>
                <Icon size={1.2} id={activeView === "all" ? "media" : activeView} white={activeView === "all"} />
            </MaterialButton>
        {/if} -->

        <MaterialZoom columns={$mediaOptions.columns} defaultValue={5} on:change={(e) => mediaOptions.set({ ...$mediaOptions, columns: e.detail })} />

        <MaterialButton
            on:click={() =>
                mediaOptions.update((a) => {
                    a.mode = slidesViews[$mediaOptions.mode]
                    return a
                })}
            title="show.{$mediaOptions.mode}"
        >
            <Icon size={1.3} id={$mediaOptions.mode} white />
        </MaterialButton>
    </FloatingInputs>
{/if}

<style>
    .tabs {
        display: flex;
        position: relative;
        background-color: var(--primary-darkest);
        align-items: stretch;
    }

    .tabs :global(button) {
        border-radius: 0;
        border: none !important;
        border-bottom: 1px solid var(--primary-lighter) !important;
        padding: 8px;
    }
    .tabs :global(button.isActive) {
        border-bottom: 1px solid var(--secondary) !important;
    }

    .grid {
        display: flex;
        flex-wrap: wrap;
        flex: 1;
        place-content: flex-start;
    }

    .grid :global(.selectElem) {
        outline-offset: -3px;
    }
    .grid :global(.isSelected) {
        border-radius: 0 !important;
    }
    /* .grid :global(#media.isSelected .main) {
        z-index: -1;
    } */

    .grid :global(svelte-virtual-list-viewport) {
        width: 100%;
        padding: 5px;
    }

    .gridgap {
        display: flex;
        flex-wrap: wrap;
        align-content: flex-start;
        padding: 5px;

        width: 100%;
        height: 100%;

        overflow-y: auto;
        overflow-x: hidden;

        padding-bottom: 60px;
    }

    .online-filters {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 4px 8px;
        background-color: var(--primary-darkest);
        border-bottom: 1px solid var(--primary-lighter);
        overflow-x: auto;
        flex-shrink: 0;
    }

    .online-filters .chip-group {
        display: flex;
        align-items: center;
        gap: 4px;
    }

    .online-filters :global(button) {
        padding: 3px 8px;
        font-size: 0.82em;
        border-radius: 4px;
        text-transform: capitalize;
        white-space: nowrap;
    }

    .online-filters :global(button.isActive) {
        background-color: var(--secondary-opacity) !important;
        color: var(--secondary-text);
    }

    .chip-divider {
        width: 1px;
        height: 18px;
        background-color: var(--primary-lighter);
        flex-shrink: 0;
    }

    .pexels-setup {
        display: flex;
        flex-direction: column;
        gap: 10px;
        max-width: 440px;
        width: 100%;
        padding: 20px;
        background-color: var(--primary-darker);
        border: 1px solid var(--primary-lighter);
        border-radius: 8px;
        text-align: center;
    }

    .pexels-hint {
        opacity: 0.75;
        font-size: 0.9em;
    }

    .pexels-error {
        color: #ff6b6b;
        font-size: 0.9em;
    }

    .pexels-input-row {
        display: flex;
        align-items: center;
        gap: 8px;
    }

    .pexels-input-row :global(.input) {
        flex: 1;
    }

    .load-more {
        display: flex;
        justify-content: center;
        width: 100%;
        padding: 12px 0 70px;
    }
</style>
