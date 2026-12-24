import { Node, Text, Yoga, Easing } from 'sphere-runtime'
import { FastTween } from '../core/fastTween.js'

export class MainMenuLogo extends Node
{
	constructor()
	{
		super()
			.setPositionType(Yoga.POSITION_TYPE_ABSOLUTE)
			.setWidth("100%")
			.setHeight("100%")
			.setMargin(Yoga.EDGE_LEFT, scalePix(80))
			.setFlexDirection(Yoga.FLEX_DIRECTION_COLUMN)
			.setJustifyContent(Yoga.JUSTIFY_CENTER)
			.setAlignItems(Yoga.ALIGN_CENTER)

		const mainFont = typeof heroTitleFontLarge !== 'undefined' && heroTitleFontLarge ? heroTitleFontLarge : grandRegular
		const verFont = typeof typingFontSmall !== 'undefined' && typingFontSmall ? typingFontSmall : typingFont
		const verLabel = typeof versionString === 'string' && versionString ? `v${versionString}` : 'v1.0.0'

		this.titleText = new Text()
			.setWidth("100%")
			.setHeight(mainFont.height)
			.setFont(mainFont)
			.setTextAlign(textAlign.center)
			.setText("Z H O N G J I N G")
			.setColor(darkGray.fadeTo(0))
			.setMargin(Yoga.EDGE_BOTTOM, scalePix(24))
			.setChildOf(this)

		this.versionText = new Text()
			.setWidth("100%")
			.setHeight(verFont.height)
			.setFont(verFont)
			.setTextAlign(textAlign.center)
			.setText(verLabel)
			.setColor(midGray.fadeTo(0))
			.setChildOf(this)

		this.tween = new FastTween(Easing.Linear)
		return this
	}

	skipIntro()
	{
		this.titleText.setColor(darkGray.fadeTo(0))
		this.versionText.setColor(midGray.fadeTo(0))
	}

	startIntro()
	{
		this.skipIntro()
		this.show()
		this.setAnimating(true)
		this.tween.easeIn([0], [1], t => {
			this.titleText.setColor(darkGray.fadeTo(t[0]))
			this.versionText.setColor(midGray.fadeTo(t[0] * .6))
		}, 40)
			.then(() => this.setAnimating(false))
	}
}
