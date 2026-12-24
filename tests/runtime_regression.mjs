import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { Pinyin } from '../scripts/libs/pinyin.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const results = []
class Stub {
    start() {}
    static isSpecial() { return false }
    static isElite() { return false }
}

// Execute production source with mocked engine boundaries.
function load(relative, supplied = {}, expose = '') {
    let source = fs.readFileSync(path.join(root, relative), 'utf8')
    const context = { console, ...supplied }
    source = source.replace(/^import[\s\S]*?['"][^'"\r\n]+['"]\s*;?[ \t]*\r?$/gm, declaration => {
        const names = declaration.match(/\{([\s\S]*?)\}/)
        if (names) for (const name of names[1].split(',').map(s => s.trim())) {
            if (!(name in context)) context[name] = Stub
        }
        return ''
    }).replace(/^export /gm, '')
    context.global = context
    vm.createContext(context)
    vm.runInContext(source + '\n' + expose, context, { filename: relative, timeout: 5000 })
    return context
}

async function test(name, action) {
    try {
        await action()
        results.push({ name, passed: true })
        console.log('PASS', name)
    } catch (error) {
        results.push({ name, passed: false, error: error.stack })
        console.error('FAIL', name, error.stack)
    }
}

function spawnerContext() {
    const context = load('scripts/core/spawner.js', {
        Random: { discrete: (lo) => lo, chance: () => true, uniform: n => n },
        powerup_freeze: false, hostilesArray: [], missionMode: false, missionTier: 1,
        omen: { typist: -2, relaxed: -1 }, omenLevel: 0, currentLevel: 1,
        timeElapsed: 0, activeAugments: {}, isPaused: () => false,
        ui: { hud: { top: { hud_level: { setText() {} } } } },
        localize: () => '', levelNumberText: () => '',
        currentTurret: { constructor: { getName: () => '' } }, Sphere: { sleep: () => Promise.resolve() },
        screenCenter: { x: 960, y: 540 },
        distanceBetween: (a, b) => Math.hypot(a.x - b.x, a.y - b.y),
        Vector: { add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y }), rotate: v => v }
    }, 'global.Spawner = Spawner')
    context.factory = { spawn(cls, threat) {
        const enemy = { constructor: cls, threat }
        context.hostilesArray.push(enemy)
        return enemy
    } }
    context.spawner = new context.Spawner()
    context.spawner.start()
    return context
}

await test('Immediate first-frame spawn, steady pacing, and wave capacity cap', () => {
    const c = spawnerContext()
    c.timeElapsed = 17
    c.spawner.on_update()
    assert.equal(c.hostilesArray.length, 1, 'first monster must spawn immediately on frame 1 without artificial blank delay')

    let previousSpawn = 1
    let lastCount = 1
    for (let frame = 2; frame <= 36000; frame++) {
        c.timeElapsed = frame * 1000 / 60
        c.spawner.on_update()
        const count = c.hostilesArray.length
        assert.ok(count <= 25)
        if (count > lastCount) {
            assert.ok(frame - previousSpawn >= 150)
            previousSpawn = frame
        }
        lastCount = count
    }
    assert.equal(c.hostilesArray.length, 25)
    c.spawner.removeThreat(c.hostilesArray.pop())
    c.timeElapsed += 2000
    c.spawner.on_update()
    assert.equal(c.hostilesArray.length, 25)
})

await test('Pause, freeze, remaining threat, and boss arrival respect their own rules', () => {
    const c = spawnerContext()
    c.isPaused = () => true
    c.timeElapsed = 100000
    c.spawner.on_update()
    assert.equal(c.hostilesArray.length, 0)
    c.isPaused = () => false
    c.powerup_freeze = true
    c.spawner.on_update()
    assert.equal(c.hostilesArray.length, 0)
    c.powerup_freeze = false
    c.spawner.existingThreat = c.spawner.getThreatBudget(c.spawner.getTimeFactor(c.spawner.currentFrame))
    c.spawner.randomSpawn()
    assert.equal(c.hostilesArray.length, 0)
    c.hostilesArray = Array(25).fill({})
    c.missionMode = true
    c.missionCountdown = 14400
    c.timeElapsed = 240000
    class Boss { static getBGM() { return '' } }
    c.spawner.incomingBoss = Boss
    c.save = { defeatedBoss: true }
    c.bgm = { fadeTo() {} }
    c.spawner.on_update()
    assert.equal(c.hostilesArray.length, 26, 'wave cap must not suppress a boss')
})

await test('Multi-part enemies reserve capacity and shooter/swarmer summons respect cap', () => {
    const c = spawnerContext()
    class Cluster extends Stub { static getSpawnCount() { return 4 } }
    c.spawner.threatTable = { Infinity: [[2, 100, Cluster]] }
    c.hostilesArray = Array.from({ length: 22 }, () => ({ constructor: Stub }))
    c.spawner.randomSpawn()
    assert.equal(c.hostilesArray.length, 22)
    c.hostilesArray.pop()
    let parts = 0
    c.factory.spawn = () => { parts = 4 }
    c.spawner.randomSpawn()
    assert.equal(parts, 4)

    let count = 0
    const common = {
        Matter: { Bounds: { overlaps: () => true } }, screenBounds: {},
        spawner: { canSpawn: () => count < 1 }, isEqual: () => true,
        screenCenter: {}, scalePix: n => n,
        Vector: { sub: () => ({}), magnitude: () => 100, mult: () => ({}), add: () => ({}) },
        Random: { discrete: () => 3, sample: array => array[0] },
        factory: { spawn: () => { count++; return {} } }
    }
    const shooter = load('scripts/enemies/shooter.js', common, 'global.Shooter = Shooter')
    const enemy = Object.assign(Object.create(shooter.Shooter.prototype), {
        body: { bounds: {}, position: {} }, destination: {}, children: [],
        currentCooldown: 0, cooldown: 100, projSpawnDistance: 60
    })
    enemy.update()
    enemy.currentCooldown = 0
    enemy.update()
    assert.equal(count, 1)

    count = 0
    const swarm = load('scripts/enemies/swarmer.js', common, 'global.Swarmer = Swarmer')
    const swarmer = Object.assign(Object.create(swarm.Swarmer.prototype), {
        atDestination: true, body: { bounds: {} }, currentCooldown: 0, cooldown: 100,
        children: Array.from({ length: 3 }, () => ({ spawnActive() { count++ } }))
    })
    swarmer.update()
    assert.equal(count, 1)
})

await test('Pooled enemies move at full 1.0x native speed without artificial slowdowns', () => {
    const c = spawnerContext()
    const enemy = { minSpeed: 0.4, maxSpeed: 0.9 }
    for (let i = 0; i < 10; i++) {
        c.spawner.clearLanes()
        const result = c.spawner.getSpawnPositionAndSpeed(enemy)
        assert.ok(result.speed >= 0.4 && result.speed <= 0.9)
        assert.equal(enemy.minSpeed, 0.4)
        assert.equal(enemy.maxSpeed, 0.9)
    }
})

function dictionaryContext(files = {}) {
    return load('scripts/core/words.js', {
        Pinyin, allowDoublePinyin: null,
        DirectoryStream: { async fromURL() {
            const names = Object.keys(files)
            return { next() {
                const name = names.shift()
                return name ? { value: { fileName: name, extension: path.extname(name), fullPath: name } } : { done: true }
            }, dispose() { throw new Error('Unsafe native directory disposal') } }
        } },
        File: { async load(name) { return files[name] } }
    })
}

await test('All bundled chapter questions use real parser, pinyin and input matching', () => {
    const c = dictionaryContext()
    let questions = 0
    for (const file of fs.readdirSync(path.join(root, 'mods')).filter(name => name.endsWith('.json'))) {
        const raw = JSON.parse(fs.readFileSync(path.join(root, 'mods', file), 'utf8'))
        const dictionary = c.parseClozeDictionary(raw)
        assert.ok(dictionary.length, file)
        for (const entry of dictionary) {
            assert.equal(entry.question.split('[____]').length, 2)
            assert.ok(!/[{}]/.test(entry.question))
            if (file === 'shl_taiyang_1.json') {
                const visibleHanzi = (entry.question.match(/[\u3400-\u9fff]/g) || []).length
                assert.ok(visibleHanzi <= 10, `${entry.question} exceeds 10 visible Hanzi (${visibleHanzi})`)
            }
            const variants = c.generateSChineseVariants(entry.answer)
            assert.ok(variants.length, entry.answer)
            for (const variant of variants) {
                assert.match(variant.word, /^[a-z]+$/, entry.answer)
                assert.equal(variant.increments.length, entry.answer.length)
                assert.equal(variant.increments.reduce((a, b) => a + b, 0), variant.word.length)
                assert.equal(c.countMatchAllVariants(variants, '***' + variant.word, false).match, entry.answer.length)
            }
            questions++
        }
    }
    console.log('  Validated questions:', questions)
})

await test('Malformed/empty mods are isolated; user ~/mods/ overrides bundled @/mods/', async () => {
    const files = { 'bad.json': '{', 'empty.json': '[]', 'notes.v2.JSON': '["测试句子，{答案}。"]' }
    const c = dictionaryContext(files)
    await c.loadExternalDictionary()
    assert.equal(c.availableModules.length, 1)
    assert.equal(c.availableModules[0].lang, 'notes.v2')
    delete files['notes.v2.JSON']
    await c.loadExternalDictionary()
    assert.equal(c.availableModules[0].lang, 'fallback_sys')
    assert.ok(!('notes.v2' in c.moduleDatabase))
    assert.equal(c.parseClozeDictionary(['{abc}', '{词条{二}', '{\u0000}', null]).length, 0)
    const repeated = c.parseClozeDictionary(['{甲乙}与{甲乙}'])
    assert.equal(repeated[0].question, '[____]与甲乙')
    assert.equal(repeated[1].question, '甲乙与[____]')

    const dirMap = {
        '@/mods/': { 'chapter_a.json': '["内置章节，{初版}。"]' },
        '~/mods/': { 'chapter_a.json': '["用户章节，{新版}。"]', 'custom_book.json': '["自定义书籍，{考点}。"]' }
    }
    const dual = load('scripts/core/words.js', {
        Pinyin, allowDoublePinyin: null, isOozaru: false,
        FS: { directoryExists: () => true, createDirectory() {} },
        DirectoryStream: { async fromURL(dir) {
            const entries = Object.keys(dirMap[dir] || {})
            return { next() {
                const name = entries.shift()
                return name ? { value: { fileName: name, extension: path.extname(name), fullPath: dir + name } } : { done: true }
            } }
        } },
        File: { async load(fullPath) {
            const dir = fullPath.startsWith('~/mods/') ? '~/mods/' : '@/mods/'
            return dirMap[dir][fullPath.slice(dir.length)]
        } }
    })
    await dual.loadExternalDictionary()
    assert.equal(dual.availableModules.length, 2)
    assert.equal(dual.moduleDatabase.chapter_a[0].answer, '新版')
    assert.equal(dual.moduleDatabase.custom_book[0].answer, '考点')
})

await test('Save loader cleans legacy bloat fields without injecting free coins', async () => {
    const stored = { coins: 123, coinsTotal: 456, turrets: {}, augments: {},
        currentDifficulty: 2, pinyinAssistMode: 'exam', spawnMultiplier: .5,
        maxConcurrent: 99, zhongjingDifficultyMigrated: true }
    const c = load('scripts/core/loader.js', {
        demo: false, isOozaru: false, isXbox: false, isSmallScreen: () => false,
        detectOptimalResolution: () => ({ width: 1280, height: 720 }),
        isResolutionSuitableForScreen: () => true,
        File: { exists: async () => true, load: async () => new Uint8Array() },
        DataType: { Bytes: 0 }, demangle: () => stored,
        audioHandler: { setBgmVolume() {}, setSfxVolume() {} },
        visualTheme: '', monochromeMode: false, muteTypingSounds: false, contrast: 0,
        avoidOverlap: false, spacesAndPunctuation: false, levelUpKey: '', allowDoublePinyin: null
    }, 'applySaveSettings = async () => {}; global.loadGame = loadGame')
    await c.loadGame()
    assert.equal(c.save.coins, 123)
    assert.ok(!('spawnMultiplier' in c.save))
    assert.ok(!('maxConcurrent' in c.save))
    assert.ok(!('currentDifficulty' in c.save))
    assert.ok(!('pinyinAssistMode' in c.save))
})

await test('Asset failures reject instead of hanging; unsupported files are ignored', async () => {
    let disposed = false
    const entries = ['a.png', 'b.txt']
    const c = load('scripts/core/loader.js', {
        demo: false,
        DirectoryStream: { fromURL: async () => ({
            next() { const name = entries.shift(); return name ? { value: { fileName: name, extension: path.extname(name) } } : { done: true } },
            dispose() { disposed = true }
        }) }
    }, 'global.loadDirectory = loadDirectory')
    await assert.rejects(c.loadDirectory('assets', ['.png'], async () => { throw new Error('bad texture') }), /bad texture/)
    assert.equal(disposed, false, 'explicit disposal crashes the bundled native engine')
})

await test('Pure cloze text stays locked to enemy position, caches layout, and never spoils pinyin', () => {
    let wraps = 0
    const draws = []
    const font = { height: 20, widthOf: s => s.length * 10,
        drawText: (_, x, y, text) => draws.push({ x, y, text }) }
    const color = { fadeTo() { return this } }
    const c = load('scripts/ui/clozeText.js', {
        Surface: { Screen: { width: 1024, height: 576 } }, scalePix: n => n,
        darkGray: color, paleYellow: color,
        ui: { inGameWordOpacity: 1 }, PrimNative: { drawFilledRectangle() {} },
        eastAsianWordWrap: (_, text, width) => { wraps++; return text.match(new RegExp('.{1,' + Math.floor(width / 10) + '}', 'g')) }
    }, 'global.renderClozeText = renderClozeText')
    const obj = { word: '桂枝汤', clozeQuestion: '头痛发热，汗出恶风，[____]主之。',
        numMatchingLetters: 0, displayedPinyin: 'gui zhi tang', wordOffset: 15,
        omenOpacity: () => 1, overlapOpacity: 1 }
    for (const matched of [0, 1, 2]) {
        draws.length = 0
        obj.numMatchingLetters = matched
        c.renderClozeText(obj, { x: 1020, y: 120 }, font)
        assert.equal(draws.some(d => d.text === obj.displayedPinyin), false, 'cloze must never spoil pinyin')
        assert.equal(obj.clozeBox.x, 1020, 'text must stay centered directly on enemy pos.x without screen clamping')
        assert.equal(obj.clozeBox.y, 120 - obj.wordOffset - obj.clozeBox.height, 'text must stay anchored directly above enemy pos.y')
    }
    assert.ok(draws.some(d => d.text.includes('[桂枝_]')))
    const count = wraps
    c.renderClozeText(obj, { x: 500, y: 400 }, font)
    assert.equal(wraps, count, 'moving a target must reuse text layout')
    assert.equal(obj.clozeBox.x, 500)

    // When temporary dev revealHiddenChars is enabled, reveal full answer and pinyin.
    draws.length = 0
    c.revealHiddenChars = true
    c.typingFontMedium = font
    obj.numMatchingLetters = 0
    c.renderClozeText(obj, { x: 500, y: 400 }, font)
    assert.ok(draws.some(d => d.text.includes('[桂枝汤]')))
    assert.ok(draws.some(d => d.text === 'gui zhi tang'))
})

await test('Failed lane allocation releases pooled enemies; typing lock pauses without corrupting speed', () => {
    let removed = 0
    const c = load('scripts/enemies/enemy.js', {
        spawner: { getSpawnPositionAndSpeed: () => null, removeThreat() { removed++ } },
        isPaused: () => false, powerup_freeze: false, currentTurret: null
    }, 'global.Enemy = Enemy')
    const enemy = Object.assign(Object.create(c.Enemy.prototype), {
        body: {}, running: true, refreshWord() {}, cease() {}
    })
    enemy.reset(2)
    assert.equal(enemy.active, false)
    assert.equal(enemy.running, false)
    assert.equal(removed, 1)

    let updates = 0
    const moving = Object.assign(Object.create(c.Enemy.prototype), {
        active: true, numMatchingLetters: 1, numMatchingQuicktimeSymbols: 0,
        currentSpeed: .8, statusEffects: [], heatRayCooldown: 0, heatRayStacks: 0,
        update() { updates++ }, handleOverlap() {}
    })
    moving.on_update()
    assert.equal(updates, 0)
    assert.equal(moving.currentSpeed, .8)
    moving.numMatchingLetters = 0
    moving.on_update()
    assert.equal(updates, 1)
})

await test('Strategy 2 word repulsion separates same-lane drones while protecting closer/locked targets', () => {
    const Vec = {
        add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y }),
        sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y }),
        mult: (v, s) => ({ x: v.x * s, y: v.y * s }),
        magnitude: v => Math.hypot(v.x, v.y),
        normalise: v => {
            const m = Math.hypot(v.x, v.y)
            return m > 1e-8 ? { x: v.x / m, y: v.y / m } : { x: 0, y: 0 }
        }
    }
    const font = { height: 40, widthOf: s => s.length * 30 }
    const make = (x, y, q, w) => ({
        active: true, running: true, word: w, clozeQuestion: q, wordOffset: 30,
        wordBounds: { min: { x: 0, y: 0 }, max: { x: 0, y: 0 } },
        numMatchingLetters: 0, numMatchingQuicktimeSymbols: 0, statusEffects: [],
        currentSpeed: 0.7, direction: { x: -1, y: 0 }, velocity: { x: -0.7, y: 0 },
        body: { position: { x, y } },
        getType: () => 0, getPosition() { return this.body.position }
    })
    const near = make(1350, 540, '太阳之为病，[____]，头项强痛。', '脉浮')
    const far = make(1380, 540, '头痛发热，汗出恶风，[____]主之。', '桂枝汤')
    const c = load('scripts/enemies/wordRepulsion.js', {
        Matter: { Body: { setPosition(b, p) { b.position = { x: p.x, y: p.y } } } },
        Vector: Vec, Surface: { Screen: { width: 1920, height: 1080 } },
        screenCenter: { x: 960, y: 540 }, scalePix: n => n,
        distanceBetween: (a, b) => Math.hypot(a.x - b.x, a.y - b.y),
        type: { enemy: 0 }, regularEastAsianLarge: font, typingFontMedium: font,
        eastAsianWordWrap: (_f, text) => [text],
        hostilesArray: [near, far], splitters: [], boss: null,
        powerup_freeze: false, revealHiddenChars: false
    }, 'global.computeEntityWordBox = computeEntityWordBox; global.resolveEnemyWordRepulsion = resolveEnemyWordRepulsion')
    const historyFar = []
    for (let f = 0; f < 100; f++) {
        far.body.position = Vec.add(far.body.position, far.velocity)
        c.resolveEnemyWordRepulsion()
        historyFar.push({ ...far.getPosition() })
    }
    assert.equal(near.getPosition().x, 1350)
    assert.equal(near.getPosition().y, 540)
    const a = c.computeEntityWordBox(near)
    const b = c.computeEntityWordBox(far)
    const overlaps = Math.min(a.maxX, b.maxX) > Math.max(a.minX, b.minX) &&
        Math.min(a.maxY, b.maxY) > Math.max(a.minY, b.minY)
    assert.equal(overlaps, false, 'farther drone must be pushed clear of closer drone word box')

    // Verify smooth overdamped settling with zero sawtooth bounce after separation.
    let maxPostAccel = 0
    for (let f = 55; f < historyFar.length; f++) {
        const vxPrev = historyFar[f - 1].x - historyFar[f - 2].x
        const vyPrev = historyFar[f - 1].y - historyFar[f - 2].y
        const vx = historyFar[f].x - historyFar[f - 1].x
        const vy = historyFar[f].y - historyFar[f - 1].y
        maxPostAccel = Math.max(maxPostAccel, Math.hypot(vx - vxPrev, vy - vyPrev))
    }
    assert.ok(maxPostAccel < 0.25, `expected smooth overdamped glide without sawtooth jitter, got maxPostAccel=${maxPostAccel.toFixed(3)}`)

    const enemySrc = fs.readFileSync(path.join(root, 'scripts/enemies/enemy.js'), 'utf8')
    assert.match(enemySrc, /this\._repelState\s*=\s*null/, 'Enemy.reset must clear _repelState for pool reuse')
})

await test('Release metadata, simplified settings, and temporary F9 dev console work as expected', () => {
    const gameJson = JSON.parse(fs.readFileSync(path.join(root, 'game.json'), 'utf8'))
    const gameSgm = fs.readFileSync(path.join(root, 'game.sgm'), 'utf8')
    assert.equal(gameJson.name, 'ZHONGJING')
    assert.equal(gameJson.author, 'ZHONGJING')
    assert.equal(gameJson.saveID, 'zhongjing')
    assert.equal(gameJson.summary, '')
    assert.match(gameSgm, /^name=ZHONGJING$/m)
    assert.match(gameSgm, /^saveID=zhongjing$/m)

    const optionsSrc = fs.readFileSync(path.join(root, 'scripts/ui/mainMenuOptions.js'), 'utf8')
    assert.equal(/OptionsDifficulty|OptionsPinyinAssistMode/.test(optionsSrc), false)
    assert.ok(/OptionsLanguageGame/.test(optionsSrc))
    assert.ok(/OptionsBGMVolume/.test(optionsSrc))
    assert.ok(/OptionsSFXVolume/.test(optionsSrc))
    assert.ok(/OptionsFullscreen/.test(optionsSrc))
    assert.ok(/OptionsResolution/.test(optionsSrc))

    const defined = {}
    let saved = 0
    const loggerCtx = load('scripts/core/console.js', {
        isOozaru: false, FileOp: { Write: 0 }, Key: { F9: 9 },
        save: { coins: 0, coinsTotal: 0 }, wpmSimulator: 0,
        saveGame: () => { saved++ },
        control: { simulateTypeString: 'abc' },
        Console: class {
            constructor(opts) { this.opts = opts }
            defineObject(name, _, methods) { defined[name] = methods }
            log() {}
        }
    }, 'global.GameLogger = GameLogger')
    const logger = new loggerCtx.GameLogger()
    assert.equal(logger.opts.logFileName, '~/zhongjing.log')
    assert.equal(logger.opts.hotKey, 9)
    assert.equal(loggerCtx.immortal, false)
    assert.equal(loggerCtx.revealHiddenChars, false)
    assert.deepEqual(Object.keys(defined.dev), ['coins', 'auto', 'show', 'god', 'help'])

    defined.dev.coins(8888)
    assert.equal(loggerCtx.save.coins, 8888)
    assert.equal(loggerCtx.save.coinsTotal, 8888)
    assert.equal(saved, 1)

    defined.dev.auto()
    assert.equal(loggerCtx.wpmSimulator, 120)
    defined.dev.auto(0)
    assert.equal(loggerCtx.wpmSimulator, 0)
    assert.equal(loggerCtx.control.simulateTypeString, '')

    defined.dev.show()
    assert.equal(loggerCtx.revealHiddenChars, true)
    defined.dev.show('off')
    assert.equal(loggerCtx.revealHiddenChars, false)

    defined.dev.god()
    assert.equal(loggerCtx.immortal, true)
    defined.dev.god('off')
    assert.equal(loggerCtx.immortal, false)
    defined.dev.god('on')
    assert.equal(loggerCtx.immortal, true)
    defined.dev.god(0)
    assert.equal(loggerCtx.immortal, false)

    const turretCtx = load('scripts/turrets/turret.js', {
        isOozaru: false, immortal: true, shields: 2,
        omenLevel: 0, omen: { relaxed: 1 },
        allWeapons: [], currentTurret: null,
        serializedLoot: {}, activeAugments: {}, powerups: [],
        audioHandler: { playAudioHook() {}, playAudioHookUI() {} },
        endGame() { throw new Error('endGame should not run while immortal') }
    }, 'global.Turret = Turret')
    const fakeTurret = Object.create(turretCtx.Turret.prototype)
    fakeTurret.health = 100
    fakeTurret.currentHealth = 100
    fakeTurret.currentShield = 0
    fakeTurret.shieldRechargeDelay = 0
    fakeTurret.getHit(999)
    assert.equal(fakeTurret.currentHealth, 100)
    assert.equal(turretCtx.shields, 2)
    turretCtx.immortal = false
    fakeTurret.getHit(25, true)
    assert.equal(fakeTurret.currentHealth, 75)
})

await test('Auto-type simulator is disabled, Cypher ASCII works, and Poet builds custom chapter clauses', async () => {
    const g = load('scripts/core/global.js', {
        Sphere: { Engine: 'neoSphere 5.9', desktopResolution: { width: 1920, height: 1080 } },
        Surface: { Screen: { width: 1920, height: 1080 } },
        Matter: { Bounds: { create: () => ({}) } },
        scalePix: n => n, regularEastAsianMedium: {},
        moduleDatabase: { ch1: [{ answer: '词条' }] },
        triggerLetters: { schinese: { Pause: 'zx', Extra_1: 'q', Extra_2: 'w' }, english: { Pause: 'p', Extra_1: 'e', Extra_2: 'r' } }
    })
    assert.equal(g.wpmSimulator, 0)
    g.changeGameLanguage('ch1')
    assert.equal(g.getTriggerLetters('Pause'), 'zx')

    const c = dictionaryContext()
    c.isGameSimplifiedChinese = true
    c.isGameChinese = true
    c.isGameTraditionalChinese = false
    c.isGameJapanese = false
    c.isGameKorean = false
    const cypherVars = c.generateVariants('AbCd')
    assert.deepEqual(JSON.parse(JSON.stringify(cypherVars)), [{ word: 'abcd', increments: [1, 1, 1, 1] }])

    c.Random = { discrete: lo => lo, sample: arr => arr[0], uniform: n => n }
    c.chinesePunctuation = { '，': ',', '。': '.' }
    c.moduleDatabase = { custom_ch: c.parseClozeDictionary(['第一句内容，第二句内容，{核心词}结尾。']) }
    const builtPoet = c.buildClozePoetParagraph('custom_ch')
    assert.ok(builtPoet)
    assert.equal(builtPoet.paragraph.length, builtPoet.variants.length)

    let completed = false
    const poetCtx = load('scripts/bosses/poet.js', {
        countMatchAllVariants: c.countMatchAllVariants,
        buildClozePoetParagraph: () => builtPoet,
        isGameSimplifiedChinese: true, isGameChinese: true, isGameTraditionalChinese: false,
        isGameJapanese: false, isGameKorean: false, isEastAsianPrimaryDisplay: true,
        spacesAndPunctuation: false, currentGameLanguage: 'custom_ch',
        poetTypingBoxPositionY: 200, poetTypingBoxWidth: 600,
        poetTypingBoxFont: { height: 20, widthOf: s => s.length * 10 },
        interfaceIconsLarge: { height: 20, widthOf: () => 20 },
        titleEastAsian: { height: 20, widthOf: s => s.length * 16 },
        typingFontSmall: { height: 12, widthOf: s => s.length * 8 },
        genQuicktimeChar: () => 1, buttonWeightGame: [],
        getQuickTimeString: () => 'A', quicktimeFontLarge: { widthOf: s => s.length * 10 },
        scalePix: n => n, usingController: false, chinesePunctuation: { '，': ',', '。': '.' },
        control: { isValidCharacterPoet: ch => /^[a-z]$/.test(ch) },
        audioHandler: { playAudioHookUI() {} }, bgm: { resume() {} }, save: {},
        missionComplete: () => { completed = true }, boss: null
    }, 'global.Poet = Poet')
    const poet = new poetCtx.Poet()
    poet.getPoetFont = () => ({ height: 20, widthOf: s => s.length * 16 })
    poet.suspend = () => {}
    poet.reset()
    await Promise.resolve()
    for (const tokenWord of builtPoet.variants.map(v => v[0].word)) {
        for (const ch of tokenWord.replace(/[^a-z]/g, '')) {
            assert.equal(poet.inputChar(ch), false)
        }
    }
    assert.equal(completed, true)
})

const report = { timestamp: new Date().toISOString(), results,
    passed: results.every(result => result.passed),
    scope: 'Production JavaScript logic with mocked engine boundaries; no native rendering or full playthrough claim.' }
fs.mkdirSync(path.join(root, 'test_reports'), { recursive: true })
fs.writeFileSync(path.join(root, 'test_reports/runtime_regression.json'), JSON.stringify(report, null, 2))
if (!report.passed) process.exitCode = 1
