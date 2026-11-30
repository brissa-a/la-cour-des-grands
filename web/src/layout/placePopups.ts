import { popupTranslate, unzoomOf } from "./popup.ts"

export function keepInStage(popup: HTMLElement): void {
  popup.style.translate = ""
  const stage = popup.closest(".stage")
  if (popup.hidden || !stage) return
  const unzoom = unzoomOf(getComputedStyle(popup).getPropertyValue("--unzoom"))
  popup.style.translate = popupTranslate(popup.getBoundingClientRect(), stage.getBoundingClientRect(), unzoom)
}

export function placePopups(root: HTMLElement): void {
  for (const popup of root.querySelectorAll<HTMLElement>("[data-popup]")) keepInStage(popup)
}
