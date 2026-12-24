import { Console } from 'sphere-runtime'
import { saveGame } from './loader.js'

// Temporary F9 testing console (remove or revert to silent logger before final .exe release).
const devCommands = {
	coins(amount)
	{
		const value = Number(amount)
		if (!Number.isFinite(value) || value < 0)
		{
			console.log("Usage: dev coins <amount>  (e.g. dev coins 9999)")
			return
		}
		const coins = Math.floor(value)
		save.coins = coins
		save.coinsTotal = Math.max(save.coinsTotal || 0, coins)
		saveGame()
		if (global.ui && ui.main_menu)
		{
			if (ui.main_menu.turrets && !ui.main_menu.turrets.hidden)
				ui.main_menu.turrets.refresh()
			if (ui.main_menu.augments && !ui.main_menu.augments.hidden)
				ui.main_menu.augments.refresh()
		}
		console.log(`Coins set to ${coins}.`)
	},

	auto(speed)
	{
		if (speed === undefined)
		{
			global.wpmSimulator = global.wpmSimulator > 0 ? 0 : 120
		}
		else if (speed === "off" || speed === "false" || Number(speed) <= 0)
		{
			global.wpmSimulator = 0
		}
		else if (speed === "on" || speed === "true")
		{
			global.wpmSimulator = 120
		}
		else
		{
			const parsed = Number(speed)
			if (!Number.isFinite(parsed))
			{
				console.log("Usage: dev auto [wpm|0]  (e.g. dev auto, dev auto 120, dev auto 0)")
				return
			}
			global.wpmSimulator = Math.max(0, parsed)
		}

		if (global.wpmSimulator <= 0 && global.control)
			control.simulateTypeString = ""

		console.log(global.wpmSimulator > 0
			? `Auto-attack ON (${global.wpmSimulator} WPM).`
			: "Auto-attack OFF.")
	},

	show(state)
	{
		if (state === undefined)
			global.revealHiddenChars = !global.revealHiddenChars
		else if (state === "on" || state === "true" || Number(state) === 1)
			global.revealHiddenChars = true
		else if (state === "off" || state === "false" || Number(state) === 0)
			global.revealHiddenChars = false
		else
		{
			console.log("Usage: dev show [on|off]  (e.g. dev show)")
			return
		}

		console.log(`Reveal hidden chars: ${global.revealHiddenChars ? "ON" : "OFF"}.`)
	},

	god(state)
	{
		const normalized = typeof state === "string" ? state.toLowerCase() : state
		if (state === undefined)
			global.immortal = !global.immortal
		else if (normalized === "on" || normalized === "true" || Number(state) === 1)
			global.immortal = true
		else if (normalized === "off" || normalized === "false" || Number(state) === 0)
			global.immortal = false
		else
		{
			console.log("Usage: dev god [on|off]  (e.g. dev god)")
			return
		}

		console.log(`God mode (immortal): ${global.immortal ? "ON" : "OFF"}.`)
	},

	help()
	{
		console.log("Temp Dev Console (F9):")
		console.log("  dev coins <num>  - Set coins (e.g. dev coins 9999)")
		console.log("  dev auto [wpm|0] - Toggle auto-attack (default 120 WPM)")
		console.log("  dev show [on|off]- Toggle hidden answer & pinyin reveal")
		console.log("  dev god [on|off] - Toggle invincibility (no damage)")
	}
}

export class GameLogger extends Console
{
	constructor()
	{
		super({
			logFileName: (typeof isOozaru === 'undefined' || !isOozaru) ? "~/zhongjing.log" : null,
			logFileOp: FileOp.Write,
			hotKey: Key.F9
		})

		global.immortal = false
		global.autoLevel = false
		global.autoLoot = false
		global.spawnerDebug = false
		global.revealHiddenChars = false

		this.defineObject('dev', null, devCommands)
		this.defineObject('c', null, devCommands)
		this.log("Temp Dev Console (F9): dev coins <num> | dev auto [wpm|0] | dev show | dev god")
	}

	on_update()
	{
		// Keyboard F9 only (ignore MouseKey.Middle from base Console).
		const hotKeyPressed = this.keyboard.isPressed(this.activationKey)
		if (hotKeyPressed && !this.wasKeyDown)
		{
			if (this.view.visible)
			{
				Keyboard.Default.clearQueue()
				this.visible = false
			}
			else
			{
				this.visible = true
			}
		}
		this.wasKeyDown = hotKeyPressed

		if (this.view.fade <= 0.0)
			this.view.line = 0.0
	}

	error(msg, e) { this.log(e !== undefined ? `${msg} ${e}` : msg) }
	warn(msg) { this.log(msg) }
}
