import { OptionsToggle } from "./optionsToggle.js"
import { saveGame } from "../core/loader.js"

export class OptionsSFXVolume extends OptionsToggle
{
	constructor(navigationMenu)
	{
		super(navigationMenu)
		this.name.setText(localize("options_SFXVolume"))
	}

	refresh()
	{
		let volume = Math.round(audioHandler.getSfxVolume() * 100)
		this.varCount.setText( Sphere.audioEnabled() ? volume + "%" : "---" )
		this.canVariableDecrease = Sphere.audioEnabled() && volume > 0
		this.canVariableIncrease = Sphere.audioEnabled() && volume < 100
		super.refresh()
	}

	changeVariable(increment)
	{
		if ((increment > 0 && this.canVariableIncrease) || (increment < 0 && this.canVariableDecrease))
		{
			audioHandler.playAudioHookUI("main_menu_options_change_value")
			audioHandler.setSfxVolume( Math.max(0, Math.min(1, Math.round((audioHandler.getSfxVolume() + increment * .1) * 10) / 10)) )
			save.sfxVolume = audioHandler.getSfxVolume()
			saveGame()
			this.refresh()
		}
	}
}