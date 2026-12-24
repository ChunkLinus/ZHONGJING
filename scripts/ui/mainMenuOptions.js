import { Node, Yoga, Text } from 'sphere-runtime'
import { OptionsLanguageGame } from './optionsLanguageGame.js'
import { OptionsBGMVolume } from './optionsBGMVolume.js'
import { OptionsSFXVolume } from './optionsSFXVolume.js'
import { OptionsFullscreen } from './optionsFullscreen.js'
import { OptionsResolution } from './optionsResolution.js'

export class MainMenuOptions extends Node
{
    constructor(navBar)
    {
        super().setHeight("100%").setWidth("100%")
            .setFlexDirection(Yoga.FLEX_DIRECTION_COLUMN)
            .setJustifyContent(Yoga.JUSTIFY_CENTER)
            .setAlignItems(Yoga.ALIGN_CENTER)
            .setPadding(Yoga.EDGE_LEFT, scalePix(40))
        this.navbar = navBar
        new Text().setFont(titleFontUI()).setText(localize("options"))
            .setWidth("100%").setTextAlign(textAlign.center).setColor(midGray)
            .setMargin(Yoga.EDGE_BOTTOM, scalePix(30)).setChildOf(this)

        this.options = [
            new OptionsLanguageGame(navBar),
            new OptionsBGMVolume(navBar),
            new OptionsSFXVolume(navBar),
            ...(!isOozaru ? [
                new OptionsFullscreen(navBar),
                new OptionsResolution(navBar)
            ] : [])
        ]
        this.options.forEach((option, i) => {
            option.setChildOf(this)
                .setTopNext(i > 0 ? this.options[i - 1] : null)
                .setBottomNext(i + 1 < this.options.length ? this.options[i + 1] : null)
        })
        this.currentCategory = 0
        this.categories = [{ options: this.options }]

        const verText = "Version: " + (typeof versionString === "string" ? versionString : "1.0.0")
        new Text().setFont(typingFontSmall).setColor(midGray.fadeTo(.5))
            .setWidth("100%").setHeight(typingFontSmall.height).setTextAlign(textAlign.center)
            .setText(verText)
            .setMargin(Yoga.EDGE_TOP, scalePix(28)).setChildOf(this)
    }

    categoryChange() {}

    refresh()
    {
        this.options.forEach(option => option.refresh())
        this.navbar.main_menu_buttons[2].setRightNext(this.options[0])
    }
}
