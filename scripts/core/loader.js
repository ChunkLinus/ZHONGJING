import { mangleData, demangle } from './storage.js'

// Load all.
export function LoadAll()
{
	return Promise.all([
		loadSprites(),
		loadSounds(),
		loadMusic(),
		loadLocalizations(),
		loadAudioHooks(),
		loadBGMSets(),
		loadGame(),
		loadShaders(),
		global.loadExternalDictionary() // <--- 【ZHONGJING：启动期扫描内置与用户题库】
	])
}

// Await all supported assets and propagate failures instead of leaving startup pending.
async function loadDirectory(directory, extensions, load)
{
    const folder = await DirectoryStream.fromURL(directory)
    const files = []
    // This bundled neoSphere build crashes on explicit disposal after iteration.
    // Keep the stream managed by the engine, as in the original resource loaders.
    while (true) {
        const file = folder.next()
        if (file.done) break
        if (extensions.includes(file.value.extension.toLowerCase())) files.push(file.value)
    }
    await Promise.all(files.map(load))
}

async function loadSprites()
{
    await loadDirectory('@/sprites/', ['.png'], async file => {
        sprites[file.fileName.replace(/\.[^.]+$/, '')] = await Texture.fromFile(file.fullPath)
    })
}

const supportedFormats = [".wav", ".flac", ".ogg", ".opus", ".it", ".mod", ".s3m", ".xm", ".voc", ".mp3"]
async function loadSounds()
{
    await loadDirectory('@/sounds/', supportedFormats, async file => {
        audioHandler.sounds[file.fileName.replace(/\.[^.]+$/, '')] = await Sample.fromFile(file.fullPath)
    })
}

async function loadMusic()
{
    await loadDirectory('@/music/', supportedFormats, async file => {
        audioHandler.music[file.fileName.replace(/\.[^.]+$/, '')] = await Sound.fromFile(file.fullPath)
    })
}

// Load hooks.
async function loadAudioHooks()
{
	if (await File.exists("@/scripts/data/audioHooks.jsonc"))
	{
		let file = await File.load("@/scripts/data/audioHooks.jsonc")
		global.audioHandler.audioHooks = JSON.parse(stripComments(file))
	}
}

// Load BGM Sets.
async function loadBGMSets()
{
	global.BGMSets = {"menu": {}, "game": {}}
	if (await File.exists("@/scripts/data/bgmSets.jsonc"))
	{
		let file = await File.load("@/scripts/data/bgmSets.jsonc")
		let data = JSON.parse(stripComments(file))
		for (let key in data)
			if ("category" in data[key])
				switch(data[key].category)
				{
					case "menu": BGMSets.menu[key] = data[key]; break
					case "game": BGMSets.game[key] = data[key]; break
					default: console.log(`Unrecognized category "${data[key].category}" for "${key}" in BGMSets.`); break
				}
	}
}

// Load loc files async.
async function loadLocalizationFiles(directory)
{
    const destinations = { '.jsonc': localization, '.wordlist': wordlists,
        '.triggers': triggerLetters, '.paragraphs': paragraphs }
    await loadDirectory(directory, Object.keys(destinations), async file => {
        const contents = await File.load(file.fullPath)
        Object.assign(destinations[file.extension.toLowerCase()], JSON.parse(stripComments(contents)))
    })
}

// Load translations.
async function loadLocalizations()
{
	global.localization = {}
	global.wordlists = {}
	global.triggerLetters = {}
	global.paragraphs = {}

	// Load localization.
	let defaultLocPath = '@/localization'
	await loadLocalizationFiles(defaultLocPath)

	// Load user localization if desktop.
	if (!isOozaru)
	{
		let userLocPath = '~/localization/'
		if (!FS.directoryExists(userLocPath))
		{
			try { FS.createDirectory(userLocPath) }
			catch { console.log("Failed to create user localization directory.") }
		}
		await loadLocalizationFiles(userLocPath)
	}
}

// Load game.
const key = global.demo ? "961" : "186"	// Obviously unsecure, more of a deterrance.
async function loadGame()
{
	// Create default save.
	let fullScreen = isSmallScreen() ? true : false
	global.save = {
		coins: 0,
		coinsTotal: 0,
		difficultyUnlocked: 1,
		fullScreen: fullScreen,
		resolution: isOozaru ?
			Sphere.desktopResolution
			: detectOptimalResolution(fullScreen),
		augments: {},
		avoidOverlap: true,
		turrets: {
			Repeater: {
				trialsRecord: { trial: 0, omen: 0 },
				endlessRecord: { score: 0, omen: 0 }
			}
		},
		gameStates: {}
	}

	// Check for old save
	const fileExists = await loadSaveFromFile(generateSaveId())

	delete save.spawnMultiplier
	delete save.maxConcurrent
	delete save.currentDifficulty
	delete save.zhongjingDifficultyMigrated
	delete save.pinyinAssistMode

	if (fileExists) return

	// Just use default
	await applySaveSettings(save.fullScreen, save.resolution)
}

async function loadSaveFromFile(saveGamePath)
{
	let fileExists = false
	try {
		fileExists = await File.exists(saveGamePath)
		if (fileExists) {
			let file = await File.load(saveGamePath, DataType.Bytes)
			save = demangle(file, key) || save
			visualTheme = "visualTheme" in save ? save.visualTheme : "darkMode" in save && save.darkMode ? "theme_dark_mode" : "theme_light_mode"
			monochromeMode = "monochromeMode" in save ? save.monochromeMode : false
			muteTypingSounds = "muteTypingSounds" in save ? save.muteTypingSounds : false
			contrast = "contrast" in save ? save.contrast : 0
			avoidOverlap = "avoidOverlap" in save ? save.avoidOverlap : true
			audioHandler.setBgmVolume( "bgmVolume" in save ? save.bgmVolume : 1 )
			audioHandler.setSfxVolume( "sfxVolume" in save ? save.sfxVolume : 1 )
			spacesAndPunctuation = "spacesAndPunctuation" in save ? save.spacesAndPunctuation : false
			levelUpKey = spacesAndPunctuation ? "Enter" : "__"
			allowDoublePinyin = "allowDoublePinyin" in save ? save.allowDoublePinyin : null

			// Update old saves.
			// -----------------

			// Convert old dark mode to theme system.
			if ("darkMode" in save)
			{
				save.visualTheme = save.darkMode ? "theme_dark_mode" : "theme_light_mode"
				delete save.darkMode
			}

			// New turret savestate.
			save.gameStates = save.gameStates || {}
			if (Array.isArray(save.turrets))
				save.turrets = {
					Repeater: {
						trialsRecord: { trial: 0, omen: 0 },
						endlessRecord: { score: 0, omen: 0 }
					}
				}
			
			// Split up old single save language into UI and typing languages.
			if ("language" in save)
			{
				save.UILanguage = save.language
				save.gameLanguage = save.language
				delete save.language
			}

			// Award main weapon unlocks to players who unlocked main weapon via requirements.
			if (!("Dec2024MainWeaponUpdate" in save))
			{
				save.mainWeaponsUnlocked = save.mainWeaponsUnlocked || {}

				// Award Heat Ray unlock.
				if (save.turrets.Repeater &&
					save.turrets.Repeater.trialsRecord &&
					save.turrets.Repeater.trialsRecord.omen > 0
				)
					save.mainWeaponsUnlocked.HeatRay = true

				// Award Barrage unlock.
				if (Object.values(save.turrets).some(turret => turret.trialsRecord && turret.trialsRecord.omen >= 3))
					save.mainWeaponsUnlocked.Barrage = true

				// Mark as updated.
				save.Dec2024MainWeaponUpdate = true
			}

			// Update old endless mode records.
			for (const weapon of Object.values(save.turrets))
				if (weapon.endlessRecord == null || typeof weapon.endlessRecord == "number")
					weapon.endlessRecord = {
						score: weapon.endlessRecord,
						omen: 0
					}

			// Fullscreen
			let isFullScreen = false
			if ("fullScreen" in save)
				isFullScreen = save.fullScreen
			if (isSmallScreen() || (isOozaru && !isXbox))
				isFullScreen = true

			// Resolution
			let res = "resolution" in save ? save.resolution : detectOptimalResolution(isFullScreen)
			if (!isResolutionSuitableForScreen(res, isFullScreen))
				res = detectOptimalResolution(isFullScreen)

			await applySaveSettings(isFullScreen, res)
		}
	} catch (e) {
		return false;
	}
	return fileExists
}

async function loadShaders()
{
	// Load alpha shader.
	const availableShaderVersions = [ "v15", "v12" ]
	var exception
	var succeeded = false
	for ( const version of availableShaderVersions )
	{
		try
		{
			global.alphaShader = await Shader.fromFiles({
				vertexFile: `@/scripts/data/shaders/${version}/alpha.vert.glsl`,
				fragmentFile: `@/scripts/data/shaders/${version}/alpha.frag.glsl`
			})
			succeeded = true
			break
		}
		catch (e)
		{
			exception = e
			console.log(`Failed to load shader: ${e}`)
		}
	}
	if( !succeeded )
		throw exception
}

async function applySaveSettings(isFullScreen, res)
{
	Sphere.fullScreen = isFullScreen
	Sphere.setResolution(res.width, res.height)
	setScreenScale()
	await loadFonts()
	calculateScreenDimensions()
}

// Save game.
export function saveGame()
{
	let data = mangleData(save, key)
	File.save(generateSaveId(), data).catch((e) => {
		console.log(`Failed to save: ${e}`)
	})
}

export function generateSaveId()
{
	let savePrefix = demo ? '~/demo_save_' : '~/save_'
	return `${savePrefix}default.sav`
}
