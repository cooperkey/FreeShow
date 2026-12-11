export function getPowerPointScale(value: { width?: number; height?: number } | undefined) {
    const scaleX = value?.width && value.width > 0 ? 1920 / value.width : 1
    const scaleY = value?.height && value.height > 0 ? 1080 / value.height : 1
    // Item top/height are stored in 1080-normalized space and rescaled to 1920 / slideAR at render time;
    // uniform attributes (fonts, strokes, padding, SVG height) live in the 1920-wide virtual canvas.
    return { x: scaleX, y: scaleY, factor: scaleX }
}
