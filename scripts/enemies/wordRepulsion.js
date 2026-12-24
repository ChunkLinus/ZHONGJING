import { Matter } from 'sphere-runtime'

// Strategy 2 smooth physical word-box repulsion (two-layer overdamped model):
// 1. Outer soft cushion (16px outside word box) smoothly decelerates approaching
//    enemies so they glide along neighbors with zero sawtooth bounce/jitter.
// 2. Inner zero-overshoot separation + minimum-axis (MTV) preference handles
//    deep overlaps without launching unrelated vertical hops on side grazes.
// 3. Priority hysteresis, sticky vertical lane memory, and per-frame net force
//    accumulation with first-order velocity damping eliminate mutual kicking
//    and sandwich vibration.

let nextRepelEntityId = 1

function getRepelState(e)
{
	if (!e._repelState)
	{
		e._repelState = {
			id: nextRepelEntityId++,
			vx: 0,
			vy: 0,
			dirY: 0,
			dirYHold: 0,
			lastOrder: -1
		}
	}
	return e._repelState
}

export function resetEnemyRepulsionState(e)
{
	if (e) e._repelState = null
}

function isImmovableEnemy(e)
{
	if (global.boss && (e === global.boss || e.parent === global.boss)) return true
	if ((e.numMatchingLetters || 0) > 0 || (e.numMatchingQuicktimeSymbols || 0) > 0) return true
	if (global.powerup_freeze) return true
	if (Array.isArray(e.statusEffects) && e.statusEffects.some(s => s[0] === "coldStatus")) return true
	return false
}

export function computeEntityWordBox(e)
{
	const pos = e.getPosition()
	const pad = scalePix(8)
	let width = 0
	let height = 0
	let pinyinHeight = 0

	if (e.clozeQuestion && !e.cyphered)
	{
		const font = typeof regularEastAsianLarge !== "undefined" ? regularEastAsianLarge : null
		const reveal = Boolean(global.revealHiddenChars)
		const matched = Math.min(Math.floor(e.numMatchingLetters || 0), (e.word || "").length)
		const slot = reveal
			? "[" + (e.word || "") + "]"
			: "[" + (e.word || "").slice(0, matched) + "_".repeat(Math.max(0, (e.word || "").length - matched)) + "]"
		const fullQuestion = e.clozeQuestion.replace("[____]", slot)
		const maxWidth = typeof Surface !== "undefined" && Surface.Screen
			? Math.min(scalePix(440), Surface.Screen.width - scalePix(40))
			: scalePix(440)

		if (e.clozeLayout && e.clozeLayout.question === fullQuestion && (!font || e.clozeLayout.font === font) && e.clozeLayout.maxWidth === maxWidth)
		{
			width = e.clozeLayout.width
			height = e.clozeLayout.lines.length * (font ? font.height : scalePix(40))
		}
		else if (font)
		{
			const lines = typeof eastAsianWordWrap === "function"
				? eastAsianWordWrap(font, fullQuestion, maxWidth)
				: [fullQuestion]
			width = Math.max(...lines.map(line => font.widthOf(line)))
			height = lines.length * font.height
		}
		else if (e.wordBounds)
		{
			width = Math.max(0, (e.wordBounds.max.x - e.wordBounds.min.x) - pad * 2)
			height = Math.max(0, (e.wordBounds.max.y - e.wordBounds.min.y) - pad * 2)
		}

		const showPinyin = reveal && Boolean(e.displayedPinyin) && typeof typingFontMedium !== "undefined" && typingFontMedium
		if (showPinyin)
		{
			pinyinHeight = typingFontMedium.height + pad
			width = Math.max(width, typingFontMedium.widthOf(e.displayedPinyin))
		}
	}
	else if (e.wordBounds)
	{
		width = Math.max(0, (e.wordBounds.max.x - e.wordBounds.min.x) - pad * 2)
		height = Math.max(0, (e.wordBounds.max.y - e.wordBounds.min.y) - pad * 2)
	}

	const marginX = scalePix(6)
	const marginY = scalePix(4)
	const halfW = width * 0.5 + pad + marginX
	const topOffset = (e.wordOffset || scalePix(30)) + height + pinyinHeight + pad + marginY
	const bottomOffset = scalePix(6)

	return {
		minX: pos.x - halfW,
		maxX: pos.x + halfW,
		minY: pos.y - topOffset,
		maxY: pos.y + bottomOffset,
		centerX: pos.x,
		centerY: pos.y - (topOffset - bottomOffset) * 0.5,
		topOffset,
		bottomOffset,
		halfW
	}
}

export function applyEnemyDisplacement(enemy, dx, dy, boxB)
{
	const pos = enemy.getPosition()
	if (!pos) return { dx: 0, dy: 0, clampedY: false }

	const screenW = typeof Surface !== "undefined" && Surface.Screen ? Surface.Screen.width : 1920
	const screenH = typeof Surface !== "undefined" && Surface.Screen ? Surface.Screen.height : 1080
	const newPos = { x: pos.x + dx, y: pos.y + dy }

	// Keep the enemy's clause inside vertical screen bounds.
	const minY = boxB.topOffset + scalePix(4)
	const maxY = screenH - boxB.bottomOffset - scalePix(4)
	let clampedY = false
	if (maxY > minY)
	{
		const clamped = Math.max(minY, Math.min(maxY, newPos.y))
		if (Math.abs(clamped - newPos.y) > 1e-4) clampedY = true
		newPos.y = clamped
	}

	// Clamp maximum outward radius so enemies never get shoved to infinity.
	const maxRadius = Math.hypot(screenCenter.x, screenCenter.y) + scalePix(100)
	const rx = newPos.x - screenCenter.x
	const ry = newPos.y - screenCenter.y
	const distFromCenter = Math.hypot(rx, ry)
	if (distFromCenter > maxRadius)
	{
		const s = maxRadius / distFromCenter
		newPos.x = screenCenter.x + rx * s
		newPos.y = screenCenter.y + ry * s
	}

	const actualDx = newPos.x - pos.x
	const actualDy = newPos.y - pos.y
	if (Math.abs(actualDx) < 1e-6 && Math.abs(actualDy) < 1e-6)
		return { dx: 0, dy: 0, clampedY }

	// Case 1: Fixed-destination enemies (Shooter, Swarmer, Warder).
	if ("destination" in enemy && enemy.destination && enemy.body)
	{
		Matter.Body.setPosition(enemy.body, newPos)
		if (enemy.atDestination)
		{
			enemy.destination = { x: newPos.x, y: newPos.y }
		}
		else
		{
			const padX = scalePix(60)
			const clampedDestY = maxY > minY
				? Math.max(minY, Math.min(maxY, enemy.destination.y + actualDy))
				: enemy.destination.y + actualDy
			enemy.destination = {
				x: Math.max(padX, Math.min(screenW - padX, enemy.destination.x + actualDx)),
				y: clampedDestY
			}
			if (enemy.velocity)
			{
				const toDest = Vector.sub(enemy.destination, newPos)
				if (Vector.magnitude(toDest) > 1e-3)
				{
					const spd = enemy.currentSpeed || Vector.magnitude(enemy.velocity)
					enemy.velocity = Vector.mult(Vector.normalise(toDest), spd)
				}
			}
		}
		return { dx: actualDx, dy: actualDy, clampedY }
	}

	// Case 2: Bodyless composite enemy (Splitter).
	if (!enemy.body && enemy.position)
	{
		enemy.position = newPos
		const toCenter = Vector.sub(screenCenter, newPos)
		if (Vector.magnitude(toCenter) > 1e-3)
		{
			enemy.direction = Vector.normalise(toCenter)
			const spd = enemy.speed || (enemy.velocity ? Vector.magnitude(enemy.velocity) : 0)
			enemy.velocity = Vector.mult(enemy.direction, spd)
		}
		if (Array.isArray(enemy.children) && enemy.apex && enemy.numShards)
		{
			enemy.children.forEach((child, i) => {
				if (!child || !child.body) return
				const rotation = i * Math.PI * 2 / enemy.numShards + (enemy.rotation || 0)
				const childPos = Vector.add(enemy.position, Vector.rotate(enemy.apex, rotation))
				Matter.Body.setPosition(child.body, childPos)
				child.rotation = rotation / Math.PI * 180
			})
		}
		return { dx: actualDx, dy: actualDy, clampedY }
	}

	// Case 3: Standard body-based enemies (Drone, ShieldDrone, Stalker, ShooterCube, released SplitterShard, SwarmerChildActive).
	if (enemy.body)
	{
		Matter.Body.setPosition(enemy.body, newPos)
		const toCenter = Vector.sub(screenCenter, newPos)
		if (Vector.magnitude(toCenter) > 1e-3)
		{
			const dir = Vector.normalise(toCenter)
			if ("direction" in enemy)
				enemy.direction = dir
			if ("angle" in enemy)
				enemy.angle = Math.atan2(toCenter.y, toCenter.x)
			if (enemy.velocity)
			{
				const spd = enemy.currentSpeed || enemy.speed || Vector.magnitude(enemy.velocity)
				enemy.velocity = Vector.mult(dir, spd)
			}
		}
	}

	return { dx: actualDx, dy: actualDy, clampedY }
}

function orderWithHysteresis(meta, hysteresisDist)
{
	const immovables = []
	const prevMovables = []
	const newMovables = []

	for (const m of meta)
	{
		if (m.immovable)
			immovables.push(m)
		else if (m.state.lastOrder >= 0)
			prevMovables.push(m)
		else
			newMovables.push(m)
	}

	immovables.sort((a, b) => (a.dist - b.dist) || (a.state.id - b.state.id))
	prevMovables.sort((a, b) => a.state.lastOrder - b.state.lastOrder)
	newMovables.sort((a, b) => (a.dist - b.dist) || (a.state.id - b.state.id))

	// Insert newly seen enemies at their natural radial distance slot.
	const movables = prevMovables.slice()
	for (const nm of newMovables)
	{
		let idx = movables.findIndex(existing => nm.dist < existing.dist)
		if (idx === -1) movables.push(nm)
		else movables.splice(idx, 0, nm)
	}

	// Hysteresis pass: only let a trailing enemy overtake a leading enemy when
	// it is decisively closer to the turret by at least hysteresisDist.
	for (let pass = 0; pass < movables.length; pass++)
	{
		let swapped = false
		for (let i = 0; i < movables.length - 1; i++)
		{
			if (movables[i + 1].dist < movables[i].dist - hysteresisDist)
			{
				const tmp = movables[i]
				movables[i] = movables[i + 1]
				movables[i + 1] = tmp
				swapped = true
			}
		}
		if (!swapped) break
	}

	const ordered = immovables.concat(movables)
	for (let i = 0; i < ordered.length; i++)
		ordered[i].state.lastOrder = i
	return ordered
}

export function resolveEnemyWordRepulsion()
{
	if (typeof screenCenter === "undefined" || !screenCenter) return
	const screenH = typeof Surface !== "undefined" && Surface.Screen ? Surface.Screen.height : 1080
	const enemyType = typeof type !== "undefined" && type ? type.enemy : 0

	// Collect unique active word-bearing enemies.
	const seen = new Set()
	const list = []
	const sources = [
		...(Array.isArray(global.hostilesArray) ? global.hostilesArray : []),
		...(Array.isArray(global.splitters) ? global.splitters : [])
	]
	for (const e of sources)
	{
		if (!e || seen.has(e)) continue
		if (!e.active || !e.running) continue
		if (typeof e.getType !== "function" || e.getType() !== enemyType) continue
		if (!e.word) continue
		if (typeof e.getPosition !== "function" || !e.getPosition()) continue
		seen.add(e)
		list.push(e)
	}

	if (list.length === 0) return
	if (list.length === 1)
	{
		const st = getRepelState(list[0])
		st.vx *= 0.5
		st.vy *= 0.5
		if (Math.abs(st.vx) < 0.01) st.vx = 0
		if (Math.abs(st.vy) < 0.01) st.vy = 0
		st.lastOrder = 0
		if (st.dirYHold > 0) st.dirYHold--
		return
	}

	const rawMeta = list.map(e => ({
		entity: e,
		state: getRepelState(e),
		immovable: isImmovableEnemy(e),
		dist: distanceBetween(e.getPosition(), screenCenter)
	}))

	const hysteresisDist = scalePix(22)
	const ordered = orderWithHysteresis(rawMeta, hysteresisDist)
	const boxes = ordered.map(m => computeEntityWordBox(m.entity))

	const softPadX = scalePix(20)
	const softPadY = scalePix(20)
	const dampingAlpha = 0.50 // Strictly overdamped (alpha > 4*k) during active contact.
	const releaseAlpha = 0.22 // Gentle coast-out when obstacle clears or dies.
	const maxExtraVert = scalePix(4.2)
	const maxExtraHoriz = scalePix(2.6)
	const maxExtraRadial = scalePix(3.0)

	for (let j = 0; j < ordered.length; j++)
	{
		const itemB = ordered[j]
		const B = itemB.entity
		const stateB = itemB.state

		if (itemB.immovable)
		{
			stateB.vx = 0
			stateB.vy = 0
			stateB.dirY = 0
			stateB.dirYHold = 0
			continue
		}

		const boxB = boxes[j]
		const posB = B.getPosition()
		const boxBHeight = boxB.topOffset + boxB.bottomOffset
		const minClampY = boxB.topOffset + scalePix(4)
		const maxClampY = screenH - boxB.bottomOffset - scalePix(4)
		const atTopWall = posB.y <= minClampY + scalePix(1.5)
		const atBottomWall = posB.y >= maxClampY - scalePix(1.5)

		const rx = posB.x - screenCenter.x
		const ry = posB.y - screenCenter.y
		const rLen = Math.hypot(rx, ry)
		const radDir = rLen > 1e-3 ? { x: rx / rLen, y: ry / rLen } : { x: 1, y: 0 }
		const velBx = B.velocity ? B.velocity.x : 0
		const velBy = B.velocity ? B.velocity.y : 0
		const inwardSpeed = B.currentSpeed || B.speed || Math.hypot(velBx, velBy) || scalePix(0.7)
		const baseEdgeSpeed = inwardSpeed * 1.25 + scalePix(0.20)

		// Track occupied vertical span of higher-priority boxes overlapping B's X column,
		// plus estimated stack height for boxes not moving away, so ceiling/floor traps
		// are detected immediately on frame 1 instead of after hitting the wall.
		let colMinY = Infinity
		let colMaxY = -Infinity
		let upStackHeight = 0
		let upStackBaseY = -Infinity
		let downStackHeight = 0
		let downStackTopY = Infinity
		for (let k = 0; k < j; k++)
		{
			const bk = boxes[k]
			if (Math.min(bk.maxX, boxB.maxX) + softPadX <= Math.max(bk.minX, boxB.minX)) continue
			if (bk.minY < colMinY) colMinY = bk.minY
			if (bk.maxY > colMaxY) colMaxY = bk.maxY
			const stK = ordered[k].state
			const hK = bk.topOffset + bk.bottomOffset
			if (stK.dirY <= 0 && bk.minY <= boxB.maxY + boxBHeight && bk.maxY >= boxB.minY - boxBHeight * 2.5)
			{
				upStackHeight += hK
				if (bk.maxY > upStackBaseY) upStackBaseY = bk.maxY
			}
			if (stK.dirY >= 0 && bk.maxY >= boxB.minY - boxBHeight && bk.minY <= boxB.maxY + boxBHeight * 2.5)
			{
				downStackHeight += hK
				if (bk.minY < downStackTopY) downStackTopY = bk.minY
			}
		}
		const estTopY = upStackBaseY > -Infinity ? Math.min(colMinY, upStackBaseY - upStackHeight) : colMinY
		const estBotY = downStackTopY < Infinity ? Math.max(colMaxY, downStackTopY + downStackHeight) : colMaxY
		const colHasRoomAbove = colMinY === Infinity || (estTopY - boxBHeight) >= scalePix(6)
		const colHasRoomBelow = colMaxY === -Infinity || (estBotY + boxBHeight) <= (screenH - scalePix(6))

		// Accumulate directional envelopes via max(+) / min(-) so stacked neighbors
		// never multiply effective spring gain (preserves overdamping) while
		// opposing sandwich forces cancel smoothly instead of vibrating.
		let posPushX = 0
		let negPushX = 0
		let posPushY = 0
		let negPushY = 0
		let anyContact = false
		let anyRealOverlap = false
		let maxRealOverlapX = 0
		let maxRealOverlapY = 0
		let verticalBlocked = false

		for (let i = 0; i < j; i++)
		{
			const A = ordered[i].entity
			const boxA = boxes[i]
			const ox = Math.min(boxA.maxX, boxB.maxX) - Math.max(boxA.minX, boxB.minX)
			const oy = Math.min(boxA.maxY, boxB.maxY) - Math.max(boxA.minY, boxB.minY)
			const bufOx = ox + softPadX
			const bufOy = oy + softPadY
			if (bufOx <= 0 || bufOy <= 0) continue

			anyContact = true
			const realOverlap = ox > 0 && oy > 0
			if (realOverlap)
			{
				anyRealOverlap = true
				if (ox > maxRealOverlapX) maxRealOverlapX = ox
				if (oy > maxRealOverlapY) maxRealOverlapY = oy
			}

			const velAx = A.velocity ? A.velocity.x : 0
			const velAy = A.velocity ? A.velocity.y : 0

			// Shallow horizontal side graze (e.g. left & right enemies meeting near turret):
			// yield horizontally along X without triggering an abrupt vertical jump.
			const isSideGraze = bufOx < bufOy * 0.72 && ox < scalePix(44)
			if (isSideGraze)
			{
				const dxSign = Math.abs(boxB.centerX - boxA.centerX) > scalePix(2)
					? Math.sign(boxB.centerX - boxA.centerX)
					: (radDir.x >= 0 ? 1 : -1)
				const closingX = Math.max(0, (velAx - velBx) * dxSign)
				const edgeSpeedX = Math.max(baseEdgeSpeed, closingX * 1.35 + scalePix(0.25))
				const softRatio = Math.min(1, bufOx / softPadX)
				const extraX = ox > 0 ? Math.min(maxExtraHoriz, ox * 0.11) : 0
				const speedX = edgeSpeedX * softRatio + extraX
				if (dxSign > 0) posPushX = Math.max(posPushX, speedX)
				else negPushX = Math.min(negPushX, -speedX)
				continue
			}

			// Vertical / same-lane overlap or cushion: check both direct adjacent gap and
			// total column clearance so stacked clusters do not trap followers against walls.
			let directAboveFree = (boxA.minY - boxBHeight) >= scalePix(6)
			let directBelowFree = (boxA.maxY + boxBHeight) <= (screenH - scalePix(6))
			if (directAboveFree || directBelowFree)
			{
				for (let k = 0; k < j; k++)
				{
					if (k === i) continue
					const bk = boxes[k]
					if (Math.min(bk.maxX, boxB.maxX) <= Math.max(bk.minX, boxB.minX)) continue
					if (directAboveFree && bk.maxY > boxA.minY - boxBHeight && bk.minY < boxA.minY)
						directAboveFree = false
					if (directBelowFree && bk.minY < boxA.maxY + boxBHeight && bk.maxY > boxA.maxY)
						directBelowFree = false
				}
			}

			const canFitAbove = !atTopWall && (directAboveFree || colHasRoomAbove)
			const canFitBelow = !atBottomWall && (directBelowFree || colHasRoomBelow)
			const centerDiffY = boxB.centerY - boxA.centerY

			let dirY = 0
			if (canFitAbove && !canFitBelow)
			{
				dirY = -1
			}
			else if (!canFitAbove && canFitBelow)
			{
				dirY = 1
			}
			else if (canFitAbove && canFitBelow)
			{
				// If B's box center is already clearly above/below A's center and not deeply
				// embedded, stay on the natural side so B never tries to cross through A.
				if (oy <= boxBHeight * 0.45 && Math.abs(centerDiffY) > scalePix(14))
				{
					dirY = Math.sign(centerDiffY)
				}
				else if (stateB.dirY !== 0 && stateB.dirYHold > 0)
				{
					dirY = stateB.dirY
				}
				else
				{
					let aboveCrowd = 0
					let belowCrowd = 0
					for (let k = 0; k < j; k++)
					{
						if (k === i) continue
						const bk = boxes[k]
						if (Math.min(bk.maxX, boxB.maxX) <= Math.max(bk.minX, boxB.minX)) continue
						if (bk.maxY > boxA.minY - boxBHeight - scalePix(4) && bk.minY < boxA.minY) aboveCrowd++
						if (bk.minY < boxA.maxY + boxBHeight + scalePix(4) && bk.maxY > boxA.maxY) belowCrowd++
					}
					if (aboveCrowd !== belowCrowd)
						dirY = aboveCrowd < belowCrowd ? -1 : 1
					else if (Math.abs(centerDiffY) > scalePix(4))
						dirY = Math.sign(centerDiffY)
					else
						dirY = (stateB.id % 2 === 0) ? 1 : -1
				}
			}
			else
			{
				dirY = 0
				verticalBlocked = true
			}

			if (dirY !== 0)
			{
				// Lock chosen vertical lane for deep overlaps so multi-enemy crowd changes
				// do not flip direction mid-maneuver.
				if (oy > boxBHeight * 0.25 || stateB.dirY === 0 || stateB.dirY === dirY || !canFitAbove || !canFitBelow)
				{
					stateB.dirY = dirY
					stateB.dirYHold = 40
				}

				const closingY = Math.max(0, (velAy - velBy) * dirY)
				const edgeSpeedY = Math.max(baseEdgeSpeed, closingY * 1.35 + scalePix(0.25))
				const softRatio = Math.min(1, bufOy / softPadY)
				const extraY = oy > 0 ? Math.min(maxExtraVert, oy * 0.11) : 0
				const speedY = edgeSpeedY * softRatio + extraY
				if (dirY > 0) posPushY = Math.max(posPushY, speedY)
				else negPushY = Math.min(negPushY, -speedY)

				// During actual overlap, add gentle outward horizontal hold that fades to 0
				// smoothly as oy -> 0, keeping B from diving ahead while sliding out.
				if (realOverlap)
				{
					const holdRatio = Math.min(1, oy / scalePix(24))
					const radHoldX = radDir.x * (inwardSpeed + scalePix(0.75)) * holdRatio
					if (radHoldX > 0) posPushX = Math.max(posPushX, radHoldX)
					else negPushX = Math.min(negPushX, radHoldX)
				}
			}
			else
			{
				// Screen ceiling & floor both blocked: push smoothly outward along radial X.
				const softRatio = Math.min(1, Math.min(bufOx / softPadX, bufOy / softPadY))
				const extraR = realOverlap ? Math.min(maxExtraRadial, ox * 0.08) : 0
				const radSpeed = baseEdgeSpeed * softRatio + extraR
				const rdx = (Math.abs(radDir.x) > 0.2 ? Math.sign(radDir.x) : (boxB.centerX >= boxA.centerX ? 1 : -1)) * radSpeed
				if (rdx > 0) posPushX = Math.max(posPushX, rdx)
				else negPushX = Math.min(negPushX, rdx)
			}
		}

		// Detect vertical sandwich (pushed both up and down simultaneously) and resolve
		// cleanly via radial outward retreat instead of up/down vibration.
		const isSandwichedY = posPushY > scalePix(0.15) && negPushY < -scalePix(0.15)
		if ((isSandwichedY || verticalBlocked) && anyContact)
		{
			const extraR = anyRealOverlap ? Math.min(maxExtraRadial, Math.min(maxRealOverlapX, maxRealOverlapY) * 0.09) : 0
			const retreatSpeed = baseEdgeSpeed + extraR
			const rxPush = radDir.x * retreatSpeed
			if (rxPush > 0) posPushX = Math.max(posPushX, rxPush)
			else negPushX = Math.min(negPushX, rxPush)
		}

		const targetVx = posPushX + negPushX
		const targetVy = posPushY + negPushY

		// First-order overdamped low-pass filter on repulsion velocity.
		const alpha = anyContact ? dampingAlpha : releaseAlpha
		stateB.vx += (targetVx - stateB.vx) * alpha
		stateB.vy += (targetVy - stateB.vy) * alpha

		if (!anyContact)
		{
			if (stateB.dirYHold > 0) stateB.dirYHold--
			if (stateB.dirYHold <= 0) stateB.dirY = 0
		}

		if (Math.abs(stateB.vx) < 0.01 && Math.abs(targetVx) < 0.01) stateB.vx = 0
		if (Math.abs(stateB.vy) < 0.01 && Math.abs(targetVy) < 0.01) stateB.vy = 0

		if (stateB.vx !== 0 || stateB.vy !== 0)
		{
			const applied = applyEnemyDisplacement(B, stateB.vx, stateB.vy, boxB)
			if (applied.clampedY)
			{
				// Prevent velocity windup against top/bottom screen limits.
				stateB.vy = applied.dy
				if (anyRealOverlap)
				{
					// Redirect blocked vertical escape cleanly into outward X step.
					const fallbackX = (Math.abs(radDir.x) > 0.2 ? Math.sign(radDir.x) : 1) * Math.min(maxExtraRadial, inwardSpeed + scalePix(0.9))
					stateB.vx += (fallbackX - stateB.vx) * dampingAlpha
				}
			}
			boxes[j] = computeEntityWordBox(B)
		}
	}
}

global.resolveEnemyWordRepulsion = resolveEnemyWordRepulsion
global.resetEnemyRepulsionState = resetEnemyRepulsionState
