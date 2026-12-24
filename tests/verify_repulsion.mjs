import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SCREEN_W = 1920
const SCREEN_H = 1080
const CENTER = { x: SCREEN_W / 2, y: SCREEN_H / 2 }

const VectorMock = {
    add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y }),
    sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y }),
    mult: (v, s) => ({ x: v.x * s, y: v.y * s }),
    magnitude: v => Math.hypot(v.x, v.y),
    normalise: v => {
        const m = Math.hypot(v.x, v.y)
        return m > 1e-8 ? { x: v.x / m, y: v.y / m } : { x: 0, y: 0 }
    },
    rotate: (v, angle) => ({
        x: v.x * Math.cos(angle) - v.y * Math.sin(angle),
        y: v.x * Math.sin(angle) + v.y * Math.cos(angle)
    })
}

const MatterMock = {
    Body: {
        setPosition(body, pos) {
            body.position = { x: pos.x, y: pos.y }
            body.bounds = {
                min: { x: pos.x - 10, y: pos.y - 10 },
                max: { x: pos.x + 10, y: pos.y + 10 }
            }
        }
    },
    Bounds: {
        create: () => ({ min: { x: 0, y: 0 }, max: { x: 0, y: 0 } }),
        overlaps: (a, b) => !(a.max.x <= b.min.x || b.max.x <= a.min.x || a.max.y <= b.min.y || b.max.y <= a.min.y)
    }
}

const fontMock = {
    height: 40,
    widthOf: text => Array.from(String(text || '')).reduce((sum, ch) => sum + (/[\u3400-\u9fff]/.test(ch) ? 36 : 18), 0),
    drawText() {}
}

function eastAsianWordWrap(font, text, maxWidth) {
    const lines = []
    let cur = ''
    let curW = 0
    for (const ch of text) {
        const w = font.widthOf(ch)
        if (cur && curW + w > maxWidth) {
            lines.push(cur)
            cur = ch
            curW = w
        } else {
            cur += ch
            curW += w
        }
    }
    if (cur) lines.push(cur)
    return lines
}

function createSimContext() {
    const context = {
        console,
        Matter: MatterMock,
        Vector: VectorMock,
        Surface: { Screen: { width: SCREEN_W, height: SCREEN_H } },
        screenCenter: CENTER,
        scalePix: n => n,
        distanceBetween: (a, b) => Math.hypot(a.x - b.x, a.y - b.y),
        type: { enemy: 0, armor: 1, pickup: 2, upgrade: 3, consumable: 4, recticle: 5 },
        regularEastAsianLarge: fontMock,
        typingFontMedium: { height: 27, widthOf: fontMock.widthOf, drawText() {} },
        eastAsianWordWrap,
        hostilesArray: [],
        splitters: [],
        boss: null,
        powerup_freeze: false,
        revealHiddenChars: false,
        currentScreen: 1,
        game: 1,
        isPaused: () => false
    }
    context.global = context
    vm.createContext(context)

    const source = fs.readFileSync(path.join(root, 'scripts/enemies/wordRepulsion.js'), 'utf8')
        .replace(/^import[\s\S]*?['"][^'"\r\n]+['"]\s*;?[ \t]*\r?$/gm, '')
        .replace(/^export /gm, '')
    vm.runInContext(source, context, { filename: 'scripts/enemies/wordRepulsion.js' })
    return context
}

function makeDrone(id, x, y, clozeQuestion, word, speed = 0.65, locked = 0) {
    const toCenter = VectorMock.normalise(VectorMock.sub(CENTER, { x, y }))
    return {
        id,
        active: true,
        running: true,
        word,
        clozeQuestion,
        wordOffset: 30,
        wordBounds: MatterMock.Bounds.create(),
        numMatchingLetters: locked,
        numMatchingQuicktimeSymbols: 0,
        statusEffects: [],
        currentSpeed: speed,
        direction: toCenter,
        velocity: VectorMock.mult(toCenter, speed),
        body: { position: { x, y }, bounds: { min: { x: x - 10, y: y - 10 }, max: { x: x + 10, y: y + 10 } } },
        getType() { return 0 },
        getPosition() { return this.body.position },
        step() {
            if (this.numMatchingLetters > 0) return
            const next = VectorMock.add(this.body.position, this.velocity)
            MatterMock.Body.setPosition(this.body, next)
        }
    }
}

function makeSplitter(id, x, y, clozeQuestion, word, speed = 0.6) {
    const toCenter = VectorMock.normalise(VectorMock.sub(CENTER, { x, y }))
    const numShards = 4
    const apex = { x: 15, y: 0 }
    const children = Array.from({ length: numShards }, () => ({
        body: { position: { x, y }, bounds: { min: { x: x - 5, y: y - 5 }, max: { x: x + 5, y: y + 5 } } },
        rotation: 0
    }))
    return {
        id,
        active: true,
        running: true,
        word,
        clozeQuestion,
        wordOffset: 35,
        wordBounds: MatterMock.Bounds.create(),
        numMatchingLetters: 0,
        numMatchingQuicktimeSymbols: 0,
        statusEffects: [],
        body: null,
        position: { x, y },
        speed,
        direction: toCenter,
        velocity: VectorMock.mult(toCenter, speed),
        rotation: 0,
        apex,
        numShards,
        children,
        getType() { return 0 },
        getPosition() { return this.position },
        step() {
            this.rotation += 0.02
            this.position = VectorMock.add(this.position, this.velocity)
            this.children.forEach((child, i) => {
                const rot = i * Math.PI * 2 / this.numShards + this.rotation
                MatterMock.Body.setPosition(child.body, VectorMock.add(this.position, VectorMock.rotate(this.apex, rot)))
            })
        }
    }
}

function makeShooter(id, x, y, destX, destY, clozeQuestion, word, speed = 0.9) {
    const toDest = VectorMock.normalise(VectorMock.sub({ x: destX, y: destY }, { x, y }))
    return {
        id,
        active: true,
        running: true,
        word,
        clozeQuestion,
        wordOffset: 50,
        wordBounds: MatterMock.Bounds.create(),
        numMatchingLetters: 0,
        numMatchingQuicktimeSymbols: 0,
        statusEffects: [],
        currentSpeed: speed,
        destination: { x: destX, y: destY },
        atDestination: false,
        velocity: VectorMock.mult(toDest, speed),
        body: { position: { x, y }, bounds: { min: { x: x - 12, y: y - 12 }, max: { x: x + 12, y: y + 12 } } },
        getType() { return 0 },
        getPosition() { return this.body.position },
        step() {
            const dist = Math.hypot(this.destination.x - this.body.position.x, this.destination.y - this.body.position.y)
            if (dist > this.currentSpeed) {
                MatterMock.Body.setPosition(this.body, VectorMock.add(this.body.position, this.velocity))
            } else {
                MatterMock.Body.setPosition(this.body, this.destination)
                this.atDestination = true
            }
        }
    }
}

function countOverlaps(ctx, entities) {
    const boxes = entities.map(e => ctx.computeEntityWordBox(e))
    let overlaps = 0
    for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
            const a = boxes[i]
            const b = boxes[j]
            const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX)
            const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY)
            if (ox > 0 && oy > 0) overlaps++
        }
    }
    return { overlaps, boxes }
}

function formatEnemies(entities) {
    return entities.map(e => {
        const p = e.getPosition()
        const d = Math.hypot(p.x - CENTER.x, p.y - CENTER.y)
        return `${e.id}(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, dist=${d.toFixed(1)})`
    }).join(' | ')
}

function analyzeJitter(histories, startFrame) {
    let maxAccel = 0
    let worstEntity = ''
    let worstFrame = -1
    let sawtoothFlips = 0

    for (const [id, pts] of Object.entries(histories)) {
        let lastSignX = 0
        let lastSignY = 0
        let lastFlipFrameX = -100
        let lastFlipFrameY = -100

        for (let f = Math.max(2, startFrame); f < pts.length; f++) {
            const vxPrev = pts[f - 1].x - pts[f - 2].x
            const vyPrev = pts[f - 1].y - pts[f - 2].y
            const vx = pts[f].x - pts[f - 1].x
            const vy = pts[f].y - pts[f - 1].y
            const accel = Math.hypot(vx - vxPrev, vy - vyPrev)
            if (accel > maxAccel) {
                maxAccel = accel
                worstEntity = id
                worstFrame = f
            }

            if (Math.abs(vx) >= 0.25) {
                const sx = Math.sign(vx)
                if (lastSignX !== 0 && sx !== lastSignX && (f - lastFlipFrameX) <= 10) {
                    sawtoothFlips++
                }
                if (lastSignX !== 0 && sx !== lastSignX) lastFlipFrameX = f
                lastSignX = sx
            }
            if (Math.abs(vy) >= 0.25) {
                const sy = Math.sign(vy)
                if (lastSignY !== 0 && sy !== lastSignY && (f - lastFlipFrameY) <= 10) {
                    sawtoothFlips++
                }
                if (lastSignY !== 0 && sy !== lastSignY) lastFlipFrameY = f
                lastSignY = sy
            }
        }
    }
    return { maxAccel, worstEntity, worstFrame, sawtoothFlips }
}

function runScenario(label, setupFn, opts) {
    const ctx = createSimContext()
    const entities = setupFn(ctx)
    const before = countOverlaps(ctx, entities)
    console.log(`\n=== ${label} ===`)
    console.log(`Initial overlaps: ${before.overlaps}`)
    console.log(`Before: ${formatEnemies(entities)}`)
    if (opts.requireInitialOverlap !== false) {
        assert.ok(before.overlaps > 0, `${label}: scenario must start with overlapping word boxes`)
    }

    const histories = Object.fromEntries(entities.map(e => [e.id, [{ ...e.getPosition() }]]))
    let zeroFrame = before.overlaps === 0 ? 0 : null
    let reOverlapFrames = 0

    for (let f = 1; f <= opts.frames; f++) {
        for (const e of entities) if (e.active) e.step()
        ctx.resolveEnemyWordRepulsion()
        const activeEntities = entities.filter(e => e.active)
        const cur = countOverlaps(ctx, activeEntities)
        if (zeroFrame === null && cur.overlaps === 0) zeroFrame = f
        else if (zeroFrame !== null && cur.overlaps > 0) reOverlapFrames++
        for (const e of entities) if (e.active) histories[e.id].push({ ...e.getPosition() })
        if (opts.onFrame) opts.onFrame(f, cur, ctx, entities)
    }

    const activeAfter = entities.filter(e => e.active)
    const after = countOverlaps(ctx, activeAfter)
    const jitterStart = zeroFrame !== null ? zeroFrame + 12 : Math.floor(opts.frames * 0.5)
    const jitter = analyzeJitter(histories, jitterStart)

    console.log(`After ${opts.frames} frames: overlaps=${after.overlaps}, firstZeroOverlapFrame=${zeroFrame}, reOverlapFrames=${reOverlapFrames}`)
    console.log(`Smoothness (from frame ${jitterStart}): maxAccel=${jitter.maxAccel.toFixed(3)} px/f^2 (${jitter.worstEntity}@f${jitter.worstFrame}), sawtoothFlips=${jitter.sawtoothFlips}`)
    console.log(`After:  ${formatEnemies(entities)}`)

    assert.ok(zeroFrame !== null && zeroFrame <= opts.maxSettleFrame,
        `${label}: expected 0 overlaps within ${opts.maxSettleFrame} frames, got zeroFrame=${zeroFrame}`)
    assert.equal(after.overlaps, 0, `${label}: expected 0 overlaps at frame ${opts.frames}, got ${after.overlaps}`)
    assert.equal(reOverlapFrames, 0, `${label}: expected 0 re-overlaps after settling, got ${reOverlapFrames}`)

    const maxAllowedAccel = opts.maxAllowedAccel ?? 0.45
    assert.ok(jitter.maxAccel <= maxAllowedAccel,
        `${label}: expected smooth motion (maxAccel <= ${maxAllowedAccel}), got ${jitter.maxAccel.toFixed(3)} on ${jitter.worstEntity}@f${jitter.worstFrame}`)
    assert.equal(jitter.sawtoothFlips, 0,
        `${label}: expected 0 sawtooth velocity reversals after settling, got ${jitter.sawtoothFlips}`)

    for (let i = 0; i < activeAfter.length; i++) {
        const box = after.boxes[i]
        assert.ok(box.minY >= 0 && box.maxY <= SCREEN_H,
            `${label}: ${activeAfter[i].id} word box out of vertical bounds [${box.minY.toFixed(1)}, ${box.maxY.toFixed(1)}]`)
    }
    if (opts.assertAfter) opts.assertAfter(ctx, entities, after, histories)
    console.log(`PASS: ${label}`)
}

// Case 1: 5 Drones spawned on the exact same horizontal lane y = 540, x = 1350..1470.
runScenario(
    'Case 1: 5 Drones on exact same horizontal lane',
    ctx => {
        const list = [
            makeDrone('D1', 1350, 540, '太阳之为病，[____]，头项强痛。', '脉浮'),
            makeDrone('D2', 1380, 540, '下之后，脉促胸满，桂枝去[____]。', '芍药汤'),
            makeDrone('D3', 1410, 540, '项背强几几，汗出，桂枝加[____]。', '葛根汤'),
            makeDrone('D4', 1440, 540, '头痛发热，汗出恶风，[____]主之。', '桂枝汤'),
            makeDrone('D5', 1470, 540, '无热恶寒者，发于阴，当温[____]。', '少阴')
        ]
        ctx.hostilesArray.push(...list)
        return list
    },
    {
        frames: 200,
        maxSettleFrame: 80,
        assertAfter: (_ctx, entities) => {
            for (const e of entities) {
                const toCenter = VectorMock.normalise(VectorMock.sub(CENTER, e.getPosition()))
                const velDir = VectorMock.normalise(e.velocity)
                const dot = toCenter.x * velDir.x + toCenter.y * velDir.y
                assert.ok(dot > 0.999, `${e.id} velocity must stay aimed at screenCenter (dot=${dot})`)
            }
        }
    }
)

// Case 2: Screenshot reproduction — 4 Drones clustered in upper-right adjacent lanes (-10°..-22°).
runScenario(
    'Case 2: 4 Drones clustered in upper-right adjacent lanes',
    ctx => {
        const clauses = [
            ['C1', -10, 480, '下之后，脉促胸满，桂枝去[____]。', '芍药汤'],
            ['C2', -14, 510, '项背强几几，汗出，桂枝加[____]。', '葛根汤'],
            ['C3', -18, 520, '头痛发热，汗出恶风，[____]主之。', '桂枝汤'],
            ['C4', -22, 540, '无热恶寒者，发于阴，当温[____]。', '少阴']
        ]
        const list = clauses.map(([id, deg, r, q, w]) => {
            const rad = deg * Math.PI / 180
            return makeDrone(id, CENTER.x + Math.cos(rad) * r, CENTER.y + Math.sin(rad) * r, q, w)
        })
        ctx.hostilesArray.push(...list)
        return list
    },
    { frames: 180, maxSettleFrame: 65 }
)

// Case 3: Typing-locked enemy immovability.
{
    let lockedOrigin = null
    runScenario(
        'Case 3: Typing-locked Drone stays stationary while followers deflect',
        ctx => {
            const a = makeDrone('LockedA', 1320, 540, '太阳之为病，[____]，头项强痛。', '脉浮', 0.7, 2)
            const b = makeDrone('FollowB', 1350, 540, '头痛发热，汗出恶风，[____]主之。', '桂枝汤', 0.7, 0)
            const c = makeDrone('FollowC', 1380, 540, '无热恶寒者，发于阴，当温[____]。', '少阴', 0.7, 0)
            lockedOrigin = { ...a.getPosition() }
            ctx.hostilesArray.push(a, b, c)
            return [a, b, c]
        },
        {
            frames: 160,
            maxSettleFrame: 60,
            assertAfter: (_ctx, entities) => {
                const posA = entities[0].getPosition()
                const drift = Math.hypot(posA.x - lockedOrigin.x, posA.y - lockedOrigin.y)
                assert.equal(drift, 0, `LockedA must move 0 px, drifted ${drift}`)
            }
        }
    )
}

// Case 4: Top-edge ceiling deflection + Splitter & Shooter compatibility.
runScenario(
    'Case 4: Top-edge deflection + Splitter & Shooter compatibility',
    ctx => {
        const dTop = makeDrone('TopDrone', 1280, 120, '太阳之为病，[____]，头项强痛。', '脉浮', 0.65)
        const sTop = makeSplitter('TopSplitter', 1300, 125, '项背强几几，汗出，桂枝加[____]。', '葛根汤', 0.6)
        const shTop = makeShooter('TopShooter', 1320, 130, 1020, 130, '头痛发热，汗出恶风，[____]主之。', '桂枝汤', 0.9)
        ctx.hostilesArray.push(dTop, shTop)
        ctx.splitters.push(sTop)
        return [dTop, sTop, shTop]
    },
    {
        frames: 180,
        maxSettleFrame: 140,
        assertAfter: (_ctx, entities) => {
            const splitter = entities[1]
            const shooter = entities[2]
            for (let i = 0; i < splitter.children.length; i++) {
                const d = Math.hypot(
                    splitter.children[i].body.position.x - splitter.position.x,
                    splitter.children[i].body.position.y - splitter.position.y
                )
                assert.ok(Math.abs(d - 15) < 0.01, `Splitter shard ${i} must follow parent (dist=${d})`)
            }
            assert.ok(shooter.destination.y >= 0 && shooter.destination.y <= SCREEN_H,
                `Shooter destination Y out of bounds: ${shooter.destination.y}`)
        }
    }
)

// Case 5: Video 00:08-00:25 reproduction — 3-stack queuing & lead enemy reaching turret (anti-jitter).
runScenario(
    'Case 5: Video 3-stack queuing toward turret without sawtooth twitching',
    ctx => {
        ctx.revealHiddenChars = true
        const top = makeDrone('FuZi', 1020, 440, '微恶寒，桂枝去芍药加[____]。', '附子汤', 0.55)
        const mid = makeDrone('TouXiang', 1080, 620, '太阳之为病，脉浮，[____]，恶寒。', '头项强痛', 0.72)
        const bot = makeDrone('MaHuang', 1110, 790, '脉浮紧，无汗发热，身疼痛，[____]。', '麻黄汤', 0.75)
        top.displayedPinyin = 'fu zi tang'
        mid.displayedPinyin = 'tou xiang jiang tong'
        bot.displayedPinyin = 'ma huang tang'
        ctx.hostilesArray.push(top, mid, bot)
        return [top, mid, bot]
    },
    {
        frames: 240,
        requireInitialOverlap: false,
        maxSettleFrame: 0,
        maxAllowedAccel: 0.45,
        onFrame: (_f, _cur, _ctx, entities) => {
            const lead = entities[0]
            if (lead.active && Math.hypot(lead.body.position.x - CENTER.x, lead.body.position.y - CENTER.y) < 30) {
                lead.active = false
                lead.running = false
            }
        }
    }
)

// Case 6: Video 00:14-00:17 reproduction — Left & right clauses grazing horizontally near turret.
runScenario(
    'Case 6: Video left-vs-right horizontal graze yields smoothly without vertical hop',
    ctx => {
        ctx.revealHiddenChars = true
        const left = makeDrone('MaiHuan', 780, 560, '太阳中风，发热，汗出，恶风，[____]。', '脉缓', 0.65)
        const right = makeDrone('TouXiang', 1220, 560, '太阳之为病，脉浮，[____]，恶寒。', '头项强痛', 0.68)
        const rightBot = makeDrone('MaHuang', 1240, 735, '脉浮紧，无汗发热，身疼痛，[____]。', '麻黄汤', 0.68)
        left.displayedPinyin = 'mai huan'
        right.displayedPinyin = 'tou xiang jiang tong'
        rightBot.displayedPinyin = 'ma huang tang'
        ctx.hostilesArray.push(left, right, rightBot)
        return [left, right, rightBot]
    },
    {
        frames: 220,
        requireInitialOverlap: true,
        maxSettleFrame: 20,
        maxAllowedAccel: 0.30,
        assertAfter: (_ctx, _entities, _after, histories) => {
            // TouXiang must NOT hop abruptly downward when grazed horizontally by MaiHuan.
            const ySeries = histories.TouXiang.map(p => p.y)
            const maxYDrift = Math.max(...ySeries) - Math.min(...ySeries)
            assert.ok(maxYDrift < 40, `Expected TouXiang to yield smoothly in X without large vertical hop, got Y drift=${maxYDrift.toFixed(1)}`)
        }
    }
)

console.log('\nAll 6 repulsion & anti-jitter stress scenarios passed.')
