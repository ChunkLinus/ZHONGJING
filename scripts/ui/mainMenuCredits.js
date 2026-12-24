import { Node, Text, Yoga } from 'sphere-runtime'

export class MainMenuCredits extends Node
{
	constructor()
	{
		super()
			.setWidth("100%")
			.setHeight("93%")
			.setPadding(Yoga.EDGE_LEFT, scalePix(80))
			.setJustifyContent(Yoga.JUSTIFY_CENTER)
			.setFlexDirection(Yoga.FLEX_DIRECTION_COLUMN)
			.setFlexWrap(Yoga.FLEX_FLEX)

		const verLabel = typeof versionString === 'string' && versionString ? `v${versionString}` : 'v1.0.0'

		new MainMenuCreditsSegment(this, "项目名称", `ZHONGJING (${verLabel})`)
		new MainMenuCreditsSegment(this, "运行引擎", "neoSphere JavaScript Engine")
		new MainMenuCreditsSegment(this, "字体致谢", "Source Han Sans (思源黑体)\nMontserrat / NTF Grand")
		new MainMenuCreditsSegment(this, "图标致谢", "Kenney Game Icons (CC0)\nLorc, Delapouite & contributors (CC BY 3.0)")

		return this
	}
}

class MainMenuCreditsSegment extends Node
{
	constructor(parent, header, names)
	{
		super()
			.setWidth("50%")
			.setPadding(Yoga.EDGE_HORIZONTAL, scalePix(20))
			.setFlexDirection(Yoga.FLEX_DIRECTION_COLUMN)
			.setMargin(Yoga.EDGE_BOTTOM, scalePix(40))
			.setChildOf(parent)

		const bodyFont = typeof regularEastAsianSmall !== 'undefined' && regularEastAsianSmall ? regularEastAsianSmall : regularFontUI()

		this.header = new Text()
			.setFont(regularFontUI())
			.setEastAsian(true)
			.setColor(darkGray)
			.setText(header)
			.setMargin(Yoga.EDGE_BOTTOM, scalePix(8))
			.setChildOf(this)

		this.names = new Text()
			.setFont(bodyFont)
			.setEastAsian(true)
			.setColor(midGray.fadeTo(.8))
			.setText(names)
			.setChildOf(this)
	}
}
