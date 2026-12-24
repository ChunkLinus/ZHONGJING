import { Yoga, Text, Node, Tween, Easing } from 'sphere-runtime'

export class TitleScreen extends Node
{
	constructor()
	{
		super()
			.setPositionType(Yoga.POSITION_TYPE_ABSOLUTE)
			.setWidth("100%")
			.setHeight("100%")
			.setFlexDirection(Yoga.FLEX_DIRECTION_COLUMN)
			.setJustifyContent(Yoga.JUSTIFY_CENTER)
			.setAlignItems(Yoga.ALIGN_CENTER)

		this.animation = new Tween(this, Easing.Linear)
		this.opacity = 0

		const mainFont = typeof heroTitleFont !== 'undefined' && heroTitleFont ? heroTitleFont : grandRegular
		const hintFont = typeof regularEastAsianSmall !== 'undefined' && regularEastAsianSmall ? regularEastAsianSmall : regularEastAsian

		this.mainTitle = new Text()
			.setFont(mainFont)
			.setWidth("100%")
			.setHeight(mainFont.height)
			.setColor(darkGray.fadeTo(0))
			.setTextAlign(textAlign.center)
			.setText("Z H O N G J I N G")
			.setMargin(Yoga.EDGE_BOTTOM, scalePix(72))
			.setChildOf(this)

		this.promptText = new Text()
			.setFont(hintFont)
			.setEastAsian(true)
			.setWidth("100%")
			.setHeight(hintFont.height)
			.setColor(midGray.fadeTo(0))
			.setTextAlign(textAlign.center)
			.setText("按任意键或点击鼠标进入")
			.setChildOf(this)

		this.setAnimating(true)
		this.animation.easeIn({opacity: 1}, 50)
			.then(() => { this.setAnimating(false) })

		return this
	}

	update()
	{
		if (this.animating)
		{
			this.mainTitle.setColor(darkGray.fadeTo(this.opacity))
			this.promptText.setColor(midGray.fadeTo(this.opacity * .7))
		}

		if (!this.hidden && !this.animating)
			if (control.lastButton || Mouse.Default.getEvent().key != null)
			{
				this.setAnimating(true)
				audioHandler.playAudioHookUI("main_menu_title_fade_out")
				this.animation.easeOut({opacity: 0}, 50)
					.then(() => {
						this.setAnimating(false)
						this.hide()
						ui.showMainMenu()
					})
			}
	}
}
