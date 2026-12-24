// Cloze questions stay anchored directly above the enemy position (matching original word positioning)
// and share one cached layout without spoiling answer pinyin (unless temp dev revealHiddenChars is ON).
export function renderClozeText(obj, pos, font)
{
    const locked = obj.numMatchingLetters > 0
    const matched = Math.min(Math.floor(obj.numMatchingLetters || 0), obj.word.length)
    const reveal = Boolean(global.revealHiddenChars)
    const slot = reveal
        ? "[" + obj.word + "]"
        : "[" + obj.word.slice(0, matched) + "_".repeat(obj.word.length - matched) + "]"
    const fullQuestion = obj.clozeQuestion.replace("[____]", slot)
    const regen = obj.wordRegenPercentage !== undefined ? obj.wordRegenPercentage : 1
    const question = regen < 1 ? fullQuestion.slice(0, Math.floor(fullQuestion.length * regen)) : fullQuestion
    if (!question) return
    const maxWidth = Math.min(scalePix(440), Surface.Screen.width - scalePix(40))
    let layout = obj.clozeLayout
    if (!layout || layout.question !== question || layout.font !== font || layout.maxWidth !== maxWidth) {
        const lines = eastAsianWordWrap(font, question, maxWidth)
        layout = obj.clozeLayout = { question, font, maxWidth, lines,
            width: Math.max(...lines.map(line => font.widthOf(line))) }
    }
    const baseOpacity = obj.omenOpacity() * ui.inGameWordOpacity
    const overlapMult = obj.overlapOpacity !== undefined ? obj.overlapOpacity : 1
    const opacity = locked ? baseOpacity : baseOpacity * overlapMult
    const pad = scalePix(8)
    const showPinyin = reveal && Boolean(obj.displayedPinyin) && typeof typingFontMedium !== 'undefined' && typingFontMedium
    const pinyinHeight = showPinyin ? typingFontMedium.height + pad : 0
    const width = Math.max(layout.width, showPinyin ? typingFontMedium.widthOf(obj.displayedPinyin) : 0)
    const height = layout.lines.length * font.height
    const x = pos.x
    const y = pos.y - obj.wordOffset - height
    obj.clozeBox = { x, y, width, height, pad, pinyinHeight }
    if (obj.wordBounds) {
        const halfW = width * 0.5 + pad
        obj.wordBounds.min.x = -halfW
        obj.wordBounds.max.x = halfW
        obj.wordBounds.min.y = -obj.wordOffset - height - pinyinHeight - pad
        obj.wordBounds.max.y = -obj.wordOffset + pad
    }
    if (locked) {
        PrimNative.drawFilledRectangle(Surface.Screen, x - width / 2 - pad, y - pinyinHeight - pad,
            x + width / 2 + pad, y + height + pad, darkGray.fadeTo(.9 * opacity))
    }
    const color = (locked ? paleYellow : darkGray).fadeTo(opacity)
    layout.lines.forEach((line, i) => {
        font.drawText(Surface.Screen, x - font.widthOf(line) / 2, y + i * font.height, line, color)
    })
    if (showPinyin) {
        typingFontMedium.drawText(Surface.Screen, x - typingFontMedium.widthOf(obj.displayedPinyin) / 2,
            y - pinyinHeight, obj.displayedPinyin, color)
    }
}
