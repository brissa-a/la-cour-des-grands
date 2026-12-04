import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type FocusEvent } from "react"
import { AddressBlock } from "./address/AddressBlock.tsx"
import type { Located } from "./address/lookup.ts"
import { createLookupSources } from "./address/sources.ts"
import { rowCount } from "./data/catalog.ts"
import { loadCommunes, loadOfficialPages, type Assembly, type DeputyId, type Person, type Sitting } from "./data/assembly.ts"
import { loadConstituencyMap } from "./data/constituencyMap.ts"
import { knownDeputy } from "./data/deputyId.ts"
import type { ColorableFeature } from "./data/features.ts"
import type { ReadText } from "./data/source.ts"
import { viewBoxAttribute } from "./data/viewBox.ts"
import { fullSiteUrl, legendShown, stageClearance, stageInput, type Chrome } from "./embed/chrome.ts"
import { embedCode, embedTitle, SITE } from "./embed/snippet.ts"
import type { Order, Screen } from "./forms/form.ts"
import { mapRatio } from "./forms/map.ts"
import { arrange, FORMS, picksOf } from "./forms/registry.ts"
import { FigureControls } from "./layout/FigureControls.tsx"
import { PhotosSwitch } from "./layout/PhotosSwitch.tsx"
import { WholeViewPill } from "./layout/WholeViewPill.tsx"
import { wholeViewLabel } from "./layout/wholeView.ts"
import type { ZoomControl, ZoomInput } from "./layout/PanZoomSvg.tsx"
import { Stage, type Locate } from "./layout/Stage.tsx"
import { Legend } from "./layout/Legend.tsx"
import { SideLegend } from "./layout/SideLegend.tsx"
import { drawnVacancies, highlightOf, sideLegendOf } from "./layout/sideLegend.ts"
import { focusReveal, stepReveal } from "./layout/reveal.ts"
import { useBlockFit } from "./layout/useBlockFit.ts"
import { VoteHeader } from "./layout/VoteHeader.tsx"
import { VoteLine } from "./layout/VoteLine.tsx"
import type { MotionPreference } from "./layout/staging.ts"
import { useDrawing } from "./layout/useDrawing.ts"
import type { FigureArea } from "./layout/freeArea.ts"
import { useStageFrame } from "./layout/useStageFrame.ts"
import { useStaging } from "./layout/useStaging.ts"
import { useMediaQuery } from "./layout/useMediaQuery.ts"
import { keyZoom, zoomRoom } from "./layout/zoom.ts"
import type { Paint } from "./paint/paint.ts"
import { colorWith, type Colored } from "./paint/registry.ts"
import { flagSettings, isSettingsShortcut, settingsAsked, settingsFlagged, type FlagStorage } from "./config/access.ts"
import { ConfigButton, ConfigPanel } from "./config/ConfigPanel.tsx"
import { useConfig } from "./config/useConfig.ts"
import { escapeAction, raisedAfter, type EscapeContext } from "./panel/bottomSheet.ts"
import { PhoneBottom } from "./panel/PhoneBottom.tsx"
import { PhoneSheet } from "./panel/PhoneSheet.tsx"
import { phraseOf, phraseText } from "./panel/phrase.ts"
import { PhraseBar } from "./panel/PhraseBar.tsx"
import { chosenOf, offerRows, type Offer } from "./panel/rows.ts"
import { besideSheet, CROWDED, toggled, votesAsked, type Side, type SideChange } from "./panel/side.ts"
import { VotesPanel } from "./panel/VotesPanel.tsx"
import { chosenVote, cleared, initialState, opted, pendingIntent, picked, type ViewState } from "./panel/viewState.ts"
import { askNote, voteBoxOf } from "./panel/voteBox.ts"
import { undrawnNotes } from "./panel/voteTexts.ts"
import { hasOpenedPanel, rememberPanelOpened } from "./preview/firstUse.ts"
import { colorLine, layoutLine, layoutPlace } from "./preview/lines.ts"
import { step, type Direction } from "./preview/neighbours.ts"
import { PreviewCard } from "./preview/PreviewCard.tsx"
import type { Point, Rect } from "./preview/placement.ts"
import { cardShown, createPreviewStore, type Hit } from "./preview/previewStore.ts"
import { stepCard } from "./preview/stepCard.ts"
import { phoneTap, wideTap } from "./preview/tap.ts"
import { DeputyPanel } from "./profile/DeputyPanel.tsx"
import { longDate } from "./profile/format.ts"
import { shownSeat } from "./profile/seat.ts"
import type { SearchPlace } from "./search/place.ts"
import { Search } from "./search/Search.tsx"
import { ShareButton } from "./copy/ShareButton.tsx"
import { Footer } from "./Footer.tsx"
import { voteParts } from "./sources/parts.ts"
import { readingOf } from "./sources/read.ts"
import { holdersOn, placesOf } from "./sources/places.ts"
import { seatsOf } from "./sources/seats.ts"
import { sourceKey, type Places, type Positional } from "./sources/shapes.ts"
import { createAtlasCache } from "./sources/atlas.ts"
import { useAtlas } from "./sources/useAtlas.ts"
import { featuresOf, loadMissing, useFeatureValues } from "./sources/useFeatureValues.ts"
import type { FeatureCache } from "./sources/values.ts"
import { DEFAULT_COLOR_FEATURE, PANEL_ORDER, partNoun } from "./sources/views.ts"
import type { Param } from "./param.ts"
import { pushParam, readParam, writeParam, writeParams } from "./url.ts"
import { HEMICYCLE, readsVote, viewParams, type ParsedView, type View } from "./view/view.ts"
import type { VotePosition } from "./votes/positions.ts"
import { sittingOn } from "./votes/sitting.ts"
import { voteFinder } from "./votes/voteSearch.ts"
import { createVoteSource, type ReadVote } from "./votes/sources.ts"
import { drawnVote, shownVote, useVoteView } from "./votes/useVoteView.ts"
import { VOTES_FILE, type Vote } from "./votes/votes.ts"

const NO_IDS: ReadonlySet<DeputyId> = new Set()
const NO_PHOTOS: readonly string[] = []
const UNPLACED = { visibility: "hidden" } as const
const PANEL_HISTORY_STATE = { panel: true }
const PHONE = "(max-width: 759px)"
const TOUCH_ONLY = "(hover: none)"
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)"

type Props = {
  assembly: Assembly
  features: readonly ColorableFeature[]
  positions: readonly Positional[]
  cache: FeatureCache
  initial: ParsedView
  chrome: Chrome
  read: ReadText
}

export function App({ assembly, features, positions, cache, initial, chrome, read }: Props) {
  const votes = useMemo(() => createVoteSource(assembly.catalog, assembly.people, read), [assembly, read])
  const finder = useMemo(() => voteFinder(votes.index), [votes])
  const voteCount = rowCount(assembly.catalog, VOTES_FILE)
  const [panel, setPanel] = useState(() => initialState(initial))
  const narrow = useMediaQuery(PHONE)
  const screen: Screen = narrow ? "phone" : "desktop"
  const view = panel.view
  const fallbackColor = panel.fallback
  const remembered = chosenVote(panel)
  const pending = pendingIntent(panel)
  const [keptVoteView, retryVote] = useVoteView(votes, remembered)
  const keptVote = shownVote(keptVoteView).read
  const voteView = drawnVote(view, keptVoteView)
  const { read: vote, settled } = shownVote(voteView)
  const pastSitting = useMemo(() => vote && sittingOn(assembly, vote.reading.roster), [assembly, vote])
  const keptSitting = useMemo(() => keptVote && sittingOn(assembly, keptVote.reading.roster), [assembly, keptVote])
  const sitting: Sitting = pastSitting ?? assembly.sitting
  const drawn = useMemo(() => sitting.deputies.map(deputy => deputy.id), [sitting])
  const seats = useMemo(() => seatsOf(sitting, assembly.background), [sitting, assembly])
  const atlasCache = useMemo(() => createAtlasCache(() => loadConstituencyMap(read).then(map => ({ map, labels: assembly.constituencyLabels }))), [read, assembly])
  const atlasLoad = useAtlas(atlasCache, view.layout.form === "map")
  const atlas = atlasLoad.kind === "ready" ? atlasLoad.atlas : null
  const holders = useMemo(() => holdersOn(vote?.reading.roster ?? null, assembly.byConstituency), [vote, assembly])
  const places = useMemo<Places | null>(() => atlas && placesOf(holders, drawn, atlas), [atlas, holders, drawn])

  const colorValues = useFeatureValues(cache, featuresOf([view.color.of]))
  const fallbackValues = useFeatureValues(cache, featuresOf([fallbackColor.of]))
  const layoutValues = useFeatureValues(cache, featuresOf(picksOf(view.layout)))
  useEffect(() => (chrome.kind === "full" ? loadMissing(cache, features, () => undefined) : undefined), [cache, features, chrome])
  const chosenColored = useMemo(
    () => colorWith(view.color, source => readingOf(source, { drawn, values: colorValues, vote, seats, places })),
    [view.color, drawn, colorValues, vote, seats, places],
  )
  const fallbackColored = useMemo(
    () => colorWith(fallbackColor, source => readingOf(source, { drawn, values: fallbackValues, vote, seats, places })),
    [fallbackColor, drawn, fallbackValues, vote, seats, places],
  )
  const lastPlainColored = useRef<Colored | null>(null)
  const lastColored = useRef<Colored | null>(null)
  const held = settled || !readsVote(view.color) ? null : lastColored.current
  const colored = held ?? chosenColored ?? fallbackColored ?? lastPlainColored.current
  lastColored.current = colored
  if (colored && colored.reading.source.kind !== "vote") lastPlainColored.current = colored

  const previewOptions = useConfig(config => config.preview)
  const [preview] = useState(() => createPreviewStore(previewOptions))
  const [selected, setSelected] = useState<DeputyId | null>(() => (chrome.kind === "full" ? deputyInUrl(assembly) : null))
  const [pinned] = useState(() => (chrome.kind === "full" ? null : deputyInUrl(assembly)))
  const ringed = selected ?? pinned
  const [panelId, setPanelId] = useState<DeputyId | null>(selected)
  const [hint, setHint] = useState(() => !hasOpenedPanel())
  const [searchResults, setSearchResults] = useState(NO_IDS)
  const [hovered, setHovered] = useState<readonly DeputyId[] | null>(null)
  const [legendLit, setLegendLit] = useState<readonly DeputyId[] | null>(null)
  const [showPhotos, setShowPhotos] = useState(() => readParam("showPic") === "true")
  const photos = useMemo(() => (showPhotos ? sitting.deputies.flatMap(deputy => (deputy.photo ? [deputy.photo] : [])) : NO_PHOTOS), [showPhotos, sitting])
  const [officialPages, setOfficialPages] = useState<ReadonlyMap<DeputyId, string>>(new Map())
  const [configOpen, setConfigOpen] = useState(false)
  const [settingsShown, setSettingsShown] = useState(() => (settingsAsked(location.hash) ? flagSettings(browserStorage(), true) : settingsFlagged(browserStorage())))
  const lookupSources = useMemo(() => createLookupSources(assembly.catalog, read), [assembly, read])
  const communes = useCallback(() => loadCommunes(read), [read])
  const [addressContext, setAddressContext] = useState<Located | null>(null)
  const phone = chrome.kind === "full" && narrow
  const touchOnly = useMediaQuery(TOUCH_ONLY)
  const crowded = useMediaQuery(CROWDED)
  const motion: MotionPreference = useMediaQuery(REDUCED_MOTION) || chrome.kind === "capture" ? "reduced" : "full"
  const [voteMissing, setVoteMissing] = useState(initial.voteDropped)
  const sheetOpen = selected !== null
  const room = { sheetOpen, crowded }
  const [side, setSide] = useState<Side>(() => besideSheet("open", room))
  const [voteAsk, setVoteAsk] = useState(0)
  const [sheetUp, moveSheet] = useReducer(raisedAfter, false)
  const svgRef = useRef<SVGSVGElement>(null)
  const phraseRef = useRef<HTMLDivElement>(null)
  const legendRef = useRef<HTMLDivElement>(null)
  const controlsRef = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLButtonElement>(null)
  const textsRef = useRef<HTMLDivElement>(null)
  const zoomControl = useRef<ZoomControl>(null)
  const locator = useRef<Locate>(null)
  const [zoomedIn, setZoomedIn] = useState(false)
  const boxed = chrome.kind === "full" && !narrow
  const { box } = assembly.background
  const figureRatio = view.layout.form === "map" && atlas ? mapRatio(atlas) : box.width / box.height
  const fit = useBlockFit(boxed, figureRatio, zoomedIn, { svg: svgRef, phrase: phraseRef, legend: legendRef, controls: controlsRef })
  const block = fit?.block ?? null
  const figureArea = useMemo<FigureArea>(
    () => (boxed ? { kind: "boxed", box: block?.figure ?? null } : { kind: "free", clearance: stageClearance(chrome) }),
    [boxed, block, chrome],
  )
  const framing = useStageFrame(svgRef, screen, figureArea)
  const frame = framing.kind === "fitted" ? framing.frame : null
  const zoom = useMemo<ZoomInput>(
    () => ({ screen, room: frame && zoomRoom(frame, fit), carried: textsRef, textScale: fit?.block.scale ?? 1, control: zoomControl, onZoomed: setZoomedIn }),
    [screen, frame, fit],
  )

  const order = useMemo(() => (settled && chosenColored ? rankThenName(chosenColored.paint, sitting) : null), [settled, chosenColored, sitting])
  const arrangement = useMemo(
    () => order && arrange(view.layout, source => readingOf(source, { drawn, values: layoutValues, vote, seats, places }), order),
    [view.layout, order, drawn, layoutValues, vote, seats, places],
  )
  const staged = useStaging(arrangement, frame, seats, drawn)
  useDrawing(
    {
      vote: voteMissing ? "missing" : voteView.status,
      valuesFailed: featuresOf([view.color.of, ...picksOf(view.layout)]).some(cache.failed) || (view.layout.form === "map" && atlasLoad.kind === "failed"),
      color: { wanted: chosenColored, shown: colored },
      arrangement: { wanted: arrangement, shown: staged.arrangement },
      framing: framing.kind,
      motion,
    },
    [staged.scene, colored?.paint],
    photos,
  )

  useEffect(() => {
    if (chrome.kind === "full") loadOfficialPages(read).then(setOfficialPages, (error: unknown) => console.error(error))
  }, [chrome, read])

  useEffect(() => preview.configure(previewOptions), [preview, previewOptions])

  useEffect(() => {
    if (chrome.kind === "full") {
      if (isPanelHistoryEntry(history.state)) history.replaceState(null, "")
      if (readParam("deputy") !== null && selected === null) writeParam("deputy", null)
    }
    writeUrl(initial.view)
  }, [])

  useEffect(() => {
    if (keptVoteView.status !== "missing") return
    update(cleared(panel))
    setVoteMissing(true)
  }, [keptVoteView.status])

  useEffect(() => setSide(current => besideSheet(current, { sheetOpen, crowded })), [sheetOpen, crowded])

  useEffect(() => {
    if (sheetOpen) moveSheet("deputy")
  }, [sheetOpen])

  const update = (next: ViewState) => {
    setVoteMissing(false)
    setPanel(next)
    writeUrl(next.view)
  }

  const open = (id: DeputyId) => {
    if (id === selected) return
    setAddressContext(null)
    show(id)
  }

  const openFromAddress = (id: DeputyId, located: Located) => {
    setAddressContext(located)
    show(id)
  }

  const openSite = (id: DeputyId) => {
    window.open(fullSiteUrl(location.href, urlParams(view, showPhotos), id), "_blank", "noopener")
  }

  const openDeputy = chrome.kind === "full" ? open : openSite

  const show = (id: DeputyId) => {
    if (id === selected) return
    if (selected === null) pushParam("deputy", id, PANEL_HISTORY_STATE)
    else writeParam("deputy", id)
    rememberPanelOpened()
    setHint(false)
    setSelected(id)
    setPanelId(id)
  }

  const close = () => {
    if (selected === null) return
    setAddressContext(null)
    if (isPanelHistoryEntry(history.state)) {
      history.back()
      return
    }
    writeParam("deputy", null)
    setSelected(null)
  }

  // history.back() closes the sheet only at popstate; until then the unfolded panel and the sheet would squeeze the figure together, and on the phone the sheet would hide the bottom sheet.
  const closeNow = () => {
    close()
    setSelected(null)
  }

  const pickVote = (vote: Vote) => {
    update(picked(panel, vote.id))
    moveSheet("vote picked")
  }

  const clearVote = () => update(cleared(panel))

  const changeSide = ({ side, closesSheet }: SideChange) => {
    if (closesSheet) closeNow()
    setSide(side)
  }

  const toggleSide = () => changeSide(toggled(side, room))

  const pickInPhrase = (offer: Offer) => {
    const { state, asksVote } = opted(panel, offer)
    update(state)
    if (!asksVote) return
    const asked = votesAsked(phone, room)
    switch (asked.kind) {
      case "bottom sheet":
        if (asked.closesSheet) closeNow()
        moveSheet("vote asked")
        break
      case "panel":
        changeSide(asked.change)
    }
    setVoteAsk(ask => ask + 1)
  }

  useEffect(() => {
    if (chrome.kind !== "full") return
    const onPopState = () => {
      const id = deputyInUrl(assembly)
      setSelected(id)
      if (id) setPanelId(id)
      else setAddressContext(null)
      writeParams(urlParams(view, showPhotos))
    }
    addEventListener("popstate", onPopState)
    return () => removeEventListener("popstate", onPopState)
  }, [chrome, assembly, view, showPhotos])

  const figureCenter = (): Point => {
    const stage = svgRef.current?.getBoundingClientRect()
    if (!stage) return { x: 0, y: 0 }
    const figure = block?.figure ?? { left: 0, top: 0, right: stage.width, bottom: stage.height }
    return { x: stage.left + (figure.left + figure.right) / 2, y: stage.top + (figure.top + figure.bottom) / 2 }
  }

  const zoomBy = (logFactor: number) => zoomControl.current?.by(logFactor, figureCenter())

  const overStage = (): { stage: Rect; fixed: Rect[] } | null => {
    const stage = svgRef.current?.getBoundingClientRect()
    const controls = controlsRef.current?.getBoundingClientRect()
    if (!stage || !controls) return null
    const pill = pillRef.current?.getBoundingClientRect()
    const overlays = [...document.querySelectorAll("[data-overlay], [data-above-stage]")].map(overlay => overlay.getBoundingClientRect())
    return { stage, fixed: [controls, ...(pill ? [pill] : []), ...overlays] }
  }

  const revealFocused = ({ target }: FocusEvent) => {
    const over = overStage()
    if (!over || !(target instanceof HTMLElement)) return
    const focus = { target: target.getBoundingClientRect(), byKeyboard: target.matches(":focus-visible") }
    const shift = focusReveal(zoomedIn, focus, over.stage, over.fixed)
    if (shift) zoomControl.current?.slide(shift)
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const step = keyZoom(e, e.target instanceof HTMLElement ? e.target : null, figureArea.kind)
      if (step === null) return
      e.preventDefault()
      zoomBy(step)
    }
    addEventListener("keydown", onKeyDown)
    return () => removeEventListener("keydown", onKeyDown)
  })

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isSettingsShortcut(e)) return
      e.preventDefault()
      const shown = flagSettings(browserStorage(), !settingsShown)
      setSettingsShown(shown)
      if (!shown) setConfigOpen(false)
    }
    addEventListener("keydown", onKeyDown)
    return () => removeEventListener("keydown", onKeyDown)
  })

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return
      const search = e.target instanceof HTMLInputElement && e.target.type === "search" ? e.target : null
      const inSearch = search === null ? null : search.value === "" ? "empty" : "typed"
      const context: EscapeContext = phone ? { screen: "phone", raised: sheetUp, inSearch } : { screen: "computer", cardShown: cardShown(preview.get().card, selected), inSearch }
      switch (escapeAction(context)) {
        case "lower sheet":
          // Left in the search, the focus would keep a tap on it from raising the sheet again.
          search?.blur()
          moveSheet("escape")
          break
        case "dismiss card":
          preview.dismiss()
          break
        case "close deputy":
          close()
          break
        case "none":
          break
      }
    }
    addEventListener("keydown", onKeyDown)
    return () => removeEventListener("keydown", onKeyDown)
  })

  const onTap = (hit: Hit | null, pointerType: string) => {
    const { card } = preview.get()
    if (phone) moveSheet("figure")
    const outcome = phone ? phoneTap(hit, card, selected) : wideTap(hit, pointerType, cardShown(card, selected) ? card : null)
    switch (outcome.kind) {
      case "open":
        if (phone) preview.show(outcome.id, null)
        openDeputy(outcome.id)
        break
      case "peek":
        preview.show(outcome.hit.id, phone ? null : outcome.hit.geometry)
        break
      case "dismiss":
        preview.dismiss()
        break
      case "close":
        close()
    }
  }

  const stepFrom = (from: DeputyId, direction: Direction) => {
    const next = step(staged.scene.lines, from, direction)
    if (next) preview.show(next, null)
  }

  const stepPreview = (direction: Direction) => {
    const from = preview.get().card?.id
    if (from === undefined) return
    stepCard(staged.scene.lines, from, selected, direction, {
      locate: id => locator.current?.(id) ?? null,
      reveal: dot => {
        const over = overStage()
        return over && stepReveal(zoomedIn, dot, over.stage, over.fixed)
      },
      slide: by => zoomControl.current?.slide(by),
      show: preview.show,
    })
  }

  const highlighted = useMemo(() => highlightOf(searchResults, hovered, legendLit), [searchResults, hovered, legendLit])

  const votePartsNow = useMemo(() => vote && voteParts(vote, drawn), [vote, drawn])
  const hoverPosition = (position: VotePosition | null) =>
    setHovered(position === null ? null : (votePartsNow?.parts.find(part => part.key === position)?.members ?? null))

  const cardLines = useCallback(
    (id: DeputyId) => ({
      color: colored && colorLine(colored, id),
      layout: colored && layoutLine(staged.reading, colored, id),
    }),
    [colored, staged],
  )
  const readerLine = useCallback((id: DeputyId) => colored && colorLine(colored, id), [colored])

  const toggleConfig = () => {
    if (!configOpen) preview.halo(null)
    setConfigOpen(!configOpen)
  }

  const closeConfig = useCallback(() => setConfigOpen(false), [])

  const togglePhotos = () => {
    setShowPhotos(!showPhotos)
    writeParam("showPic", showPhotos ? null : "true")
  }

  const chosen = useMemo(() => chosenOf(remembered, keptVote), [remembered, keptVote])
  const rows = useMemo(() => offerRows({ features, order: PANEL_ORDER, positions }), [features, positions])
  const voteDate = keptVote !== null && keptVote.vote.id === remembered ? keptVote.vote.date : null
  const phrase = useMemo(() => phraseOf({ view, rows, pending, vote: remembered === null ? null : { date: voteDate } }), [view, rows, pending, remembered, voteDate])
  const legendVote = useMemo(
    () => (colored?.reading.source.kind === "vote" && vote ? { kind: vote.vote.kind, tally: vote.reading.tally } : null),
    [colored?.reading.source.kind, vote],
  )
  const sideLegend = useMemo(
    () =>
      colored && sideLegendOf({ legend: colored.paint.legend, vote: legendVote, hollow: staged.scene.hollow, vacancies: drawnVacancies(staged.scene.marks) }),
    [colored, legendVote, staged.scene],
  )

  if (colored === null) return null

  const panelDeputy = panelId === null ? undefined : (sitting.byId.get(panelId) ?? assembly.people.get(panelId))
  const panelOutOfView = panelDeputy === undefined ? null : outOfView(panelDeputy, sitting, vote)
  const colorsVote = colored.reading.source.kind === "vote"
  const outcome = chrome.kind === "capture" && voteView.status === "ready" ? voteView.labels.result[voteView.read.vote.result] : null
  const drawnForm = staged.arrangement?.form ?? HEMICYCLE.form
  const layoutGlyph = FORMS[drawnForm].glyph
  const folded = side !== "open"
  const classes = ["app", selected && "panel-open", !phone && folded && "side-folded"].filter(Boolean).join(" ")
  const openSheet = selected !== null && panelDeputy ? { name: `${panelDeputy.first_name} ${panelDeputy.last_name}`, onClose: close } : null
  const voteHeader = voteView.status !== "none" && (
      <VoteHeader
        view={voteView}
        undrawn={pastSitting ? undrawnNotes(pastSitting.unplaced) : []}
        legend={colorsVote}
        store={preview}
        selected={selected}
        onHover={hoverPosition}
      />
    )
  const viewEmbedCode = () => embedCode(location.href, urlParams(view, showPhotos), embedTitle(view, chosen))
  const shareTarget = () => ({
    title: SITE,
    text: phraseText(phraseOf({ view, rows, pending: null, vote: remembered === null ? null : { date: voteDate } })),
    url: fullSiteUrl(location.href, urlParams(view, showPhotos), null),
  })
  const chosenBox = voteBoxOf({ view, kept: keptVoteView, missing: voteMissing, sitting: keptSitting })
  const footer = <Footer generated={assembly.catalog.generated} settings={settingsShown && <ConfigButton open={configOpen} onToggle={toggleConfig} />} />
  const phraseBar = <PhraseBar phrase={phrase} onPick={pickInPhrase} />
  const search = (place: SearchPlace) => (
    <Search
      assembly={assembly}
      loadCommunes={communes}
      findVotes={finder}
      lookupSources={lookupSources}
      onHalo={preview.halo}
      onSelect={open}
      onAddress={openFromAddress}
      onVote={pickVote}
      onResults={setSearchResults}
      place={place}
    />
  )
  const stage = (
    <Stage
      svgRef={svgRef}
      viewBox={viewBoxAttribute(assembly.background.box)}
      deputies={sitting.deputies}
      scene={staged.scene}
      places={staged.places}
      highlighted={highlighted}
      showPhotos={showPhotos}
      colorOf={colored.paint.colorOf}
      store={preview}
      selected={ringed}
      input={stageInput(chrome)}
      zoom={zoom}
      motion={motion}
      caption={outcome}
      onTap={onTap}
      locator={locator}
    />
  )
  const legend = legendShown(chrome, colored.reading.source, view.layout) && (
    <Legend
      paint={colored.paint}
      store={preview}
      selected={ringed}
      onHover={setHovered}
      excerpt={chrome.kind === "capture" ? { noun: colored.reading.source.kind === "category" ? partNoun(colored.reading.source.key) : "valeurs" } : null}
    />
  )
  const card = (
    <PreviewCard
      store={preview}
      people={sitting.byId}
      lines={cardLines}
      layoutGlyph={layoutGlyph}
      selected={selected}
      hint={chrome.kind === "clean" || hint}
      opens={chrome.kind === "clean" ? { kind: "site" } : { kind: "panel", onStep: stepPreview }}
      onOpen={openDeputy}
    />
  )

  const photosSwitch = <PhotosSwitch on={showPhotos} onToggle={togglePhotos} />
  const wholePill = (
    <WholeViewPill
      pillRef={pillRef}
      label={wholeViewLabel(drawnForm)}
      shown={zoomedIn}
      beside={phone ? null : { controls: controlsRef, legendLeft: block?.legend.left ?? null }}
      onWhole={() => zoomControl.current?.whole(figureCenter())}
    />
  )

  if (chrome.kind === "capture")
    return (
      <div className="app">
        <main className="stage">
          {stage}
          {legend && (
            <div className="stage-bottom" data-cover="">
              {legend}
            </div>
          )}
        </main>
      </div>
    )

  if (chrome.kind === "clean")
    return (
      <div className="app">
        <main className="stage">
          {chrome.title && voteView.status !== "none" && <VoteLine view={voteView} />}
          {stage}
          <div className="stage-bottom">
            {legend}
            <a className="site-link" href={fullSiteUrl(location.href, urlParams(view, showPhotos), null)} target="_blank" rel="noopener">
              La cour des grands ↗
            </a>
          </div>
        </main>
        {card}
      </div>
    )

  return (
    <div className={classes}>
      {phone ? (
        <div className="phone-phrase">{phraseBar}</div>
      ) : (
        <VotesPanel
          folded={folded}
          index={votes.index}
          finder={finder}
          voteCount={voteCount}
          chosen={remembered}
          kept={keptVote?.vote ?? null}
          box={chosenBox}
          asking={askNote(pending)}
          ask={voteAsk}
          share={<ShareButton target={shareTarget} embed={viewEmbedCode} />}
          footer={footer}
          onPick={pickVote}
          onDrop={clearVote}
          onRetry={retryVote}
          onFold={toggleSide}
        />
      )}
      <main className="stage">
        {stage}
        {phone && <div className="whole-view-rail">{wholePill}</div>}
        <FigureControls
          controlsRef={controlsRef}
          help={hint && selected === null ? (touchOnly || phone ? "touch" : "mouse") : null}
          photos={phone && photosSwitch}
          onZoom={zoomBy}
        />
        {!phone && wholePill}
        {!phone && (
          <div className="block-texts">
            <div className="block-zoom" ref={textsRef} onFocus={revealFocused}>
              <div className="block-phrase" data-obstacle="" style={block ? { left: block.phrase.left, top: block.phrase.top, width: block.phrase.width, scale: `${block.scale}` } : UNPLACED}>
                <div ref={phraseRef}>{phraseBar}</div>
              </div>
              <div className="block-legend" data-obstacle="" style={block ? { left: block.legend.left, top: block.legend.top, scale: `${block.scale}` } : UNPLACED}>
                <div className="block-legend-body" ref={legendRef}>
                  {sideLegend && (
                    <SideLegend
                      key={`${sourceKey(colored.reading.source)} ${vote?.vote.id ?? ""}`}
                      legend={sideLegend}
                      colorOf={colored.paint.colorOf}
                      store={preview}
                      selected={ringed}
                      onLight={setLegendLit}
                    />
                  )}
                  <div className="legend-foot" data-legend-foot="">
                    {photosSwitch}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
        {phone && (
          <div className="stage-bottom" data-overlay="">
            {voteHeader}
            {legend}
          </div>
        )}
      </main>
      {phone ? (
        <PhoneBottom
          sheetUp={sheetUp}
          store={preview}
          people={sitting.byId}
          readerLine={readerLine}
          onOpen={open}
          onStep={stepFrom}
          sheet={
            <PhoneSheet
              up={sheetUp}
              index={votes.index}
              chosen={remembered}
              kept={keptVote?.vote ?? null}
              box={chosenBox}
              asking={askNote(pending)}
              ask={voteAsk}
              search={search({ kind: "phone", figure: { drawn: id => sitting.byId.has(id), onSee: () => moveSheet("figure") } })}
              share={<ShareButton target={shareTarget} embed={null} />}
              footer={footer}
              onMove={moveSheet}
              onPick={pickVote}
              onDrop={clearVote}
              onRetry={retryVote}
            />
          }
        />
      ) : (
        card
      )}
      {configOpen && <ConfigPanel onClose={closeConfig} />}
      {panelDeputy && (
        <DeputyPanel
          deputy={panelDeputy}
          seat={shownSeat(panelDeputy.id, sitting, assembly.byId)}
          open={selected !== null}
          colored={colored}
          place={layoutPlace(staged.reading, colored, staged.scene.where(panelDeputy.id))}
          layoutGlyph={layoutGlyph}
          outOfView={panelOutOfView}
          officialPage={officialPages.get(panelDeputy.id)}
          address={
            addressContext && <AddressBlock located={addressContext} deputy={panelDeputy} assembly={assembly} onOpen={show} />
          }
          closable={phone}
          onClose={close}
        />
      )}
      {!phone && search({ kind: "floating", sheet: openSheet })}
    </div>
  )
}

function rankThenName({ rank }: Paint, sitting: Sitting): Order {
  const name = (id: DeputyId) => sitting.byId.get(id)?.last_name ?? ""
  return (a, b) => rank(a) - rank(b) || name(a).localeCompare(name(b))
}

function writeUrl(view: View): void {
  writeParams(viewParams(view, DEFAULT_COLOR_FEATURE))
}

function urlParams(view: View, showPhotos: boolean): readonly Param[] {
  return [...viewParams(view, DEFAULT_COLOR_FEATURE), ["showPic", showPhotos ? "true" : null]]
}

function outOfView(person: Person, sitting: Sitting, vote: ReadVote | null): string | null {
  if (vote !== null) return vote.reading.positions.has(person.id) ? null : `Ne siégeait pas le ${longDate(vote.vote.date)}`
  return sitting.byId.has(person.id) || person.in_office === "yes" ? null : "Ne siège plus"
}

function deputyInUrl(assembly: Assembly): DeputyId | null {
  return knownDeputy(assembly.people, readParam("deputy"))
}

function isPanelHistoryEntry(state: unknown): boolean {
  return typeof state === "object" && state !== null && "panel" in state && state.panel === true
}

const NO_STORAGE: FlagStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }

function browserStorage(): FlagStorage {
  try {
    return localStorage
  } catch {
    return NO_STORAGE
  }
}
