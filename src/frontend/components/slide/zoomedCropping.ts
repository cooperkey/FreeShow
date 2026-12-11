import type { Cropping, Resolution } from "../../../types/Settings"

/**
 * Computes CSS cropping and letterboxing styles for an output slide in actual container CSS pixels.
 */
export function computeCroppedStyle(cropping: Cropping | undefined, res: Resolution, containerSize: Resolution, isOutputResolutionAsRatio = false): string {
    if (!cropping) return ""

    const top = Number(cropping.top) || 0
    const bottom = Number(cropping.bottom) || 0
    const left = Number(cropping.left) || 0
    const right = Number(cropping.right) || 0

    const minusHeight = top + bottom
    const minusWidth = right + left
    if (!minusHeight && !minusWidth) return ""

    let style = ""
    if (isOutputResolutionAsRatio) {
        style += `margin-top: ${top}px;`
        style += `margin-bottom: ${bottom}px;`
        style += `margin-inline-start: ${left}px;`
        style += `margin-inline-end: ${right}px;`
        style += `width: calc(100% - ${minusWidth}px);`
        style += `height: calc(100% - ${minusHeight}px);`
        style += `aspect-ratio: auto;`
        return style
    }

    let paddingSides = 0
    let paddingTops = 0
    const slideAR = (res?.width || 16) / (res?.height || 9)
    const availableWidth = Math.max(1, (containerSize?.width || 1920) - minusWidth)
    const availableHeight = Math.max(1, (containerSize?.height || 1080) - minusHeight)
    const availableAR = availableWidth / availableHeight

    if (availableAR >= slideAR) {
        paddingSides = (availableWidth - availableHeight * slideAR) / 2
    } else {
        paddingTops = (availableHeight - availableWidth / slideAR) / 2
    }

    style += `margin-top: ${top + paddingTops}px;`
    style += `margin-bottom: ${bottom + paddingTops}px;`

    const totalHorizontalMargin = minusWidth + paddingSides * 2
    style += `width: calc(100% - ${totalHorizontalMargin}px);`
    style += `margin-inline-end: ${right + paddingSides}px;`
    style += `margin-inline-start: ${left + paddingSides}px;`
    style += `height: auto;`

    return style
}
