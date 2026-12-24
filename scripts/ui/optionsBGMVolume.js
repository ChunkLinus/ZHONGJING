import { OptionsToggle } from "./optionsToggle.js"
import { saveGame } from "../core/loader.js"

export class OptionsBGMVolume extends OptionsToggle
{
	constructor(navigationMenu)
	{
		super(navigationMenu)
		this.name.setText(localize("options_BGMVolume"))
	}

	refresh()
	{
		const text = Sphere.audioEnabled() ? Math.round(audioHandler.getBgmVolume() * 100) + "%" : "---"
		this.varCount.setText(text)
		this.canVariableDecrease = Sphere.audioEnabled() && audioHandler.getBgmVolume() > 0
		this.canVariableIncrease = Sphere.audioEnabled() && audioHandler.getBgmVolume() < 1
		super.refresh()
	}

	changeVariable(increment)
	{
		if ((increment > 0 && this.canVariableIncrease) || (increment < 0 && this.canVariableDecrease))
		{
			audioHandler.playAudioHookUI("main_menu_options_change_value")
			audioHandler.setBgmVolume(Math.max(0, Math.min(1, Math.round((audioHandler.getBgmVolume() + increment * .1) * 10) / 10)))
			save.bgmVolume = audioHandler.getBgmVolume()
			saveGame()
			this.refresh()
		}
	}
}