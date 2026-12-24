import { Random, Matter } from 'sphere-runtime'
import { FastTween } from '../core/fastTween.js'
import { Enemy } from './enemy.js'
import { calcRandomInboundsDistance } from './enemyMovement.js'
import { Impact } from '../effects/impact.js'

export class Shooter extends Enemy
{
	static getName() { return localize("enemy_shooter_title") }
	static getDesc() { return localize("enemy_shooter_desc") }
	static isSpecial() { return true }

	constructor()
	{
		// Superclass constructor.
		super(scalePix(15))

		this.isInBounds = false

		// Define consts.
		this.experience = 20
		this.isSpecial = true
		this.isBlocker = true
		this.damage = 25
		this.minSpeed = scalePix(1)
		this.maxSpeed = scalePix(2)
		this.projSpawnDistance = 60
		this.wordOffset = scalePix(50)
		this.projectile = ShooterCube
	}

	reset(threat)
	{
		this.minSpeed = scalePix(.75)
		this.maxSpeed = scalePix(1.25)

		// Call superclass reset.
		super.reset(threat)
		if (!this.active) return

		// Reset vars.
		this.setHealth(300)
		this.isInBounds = false

		// First destination.
		let direction = Vector.normalise(Vector.sub(this.body.position, screenCenter))
		this.destination = calcRandomInboundsDistance(direction, scalePix(500), scalePix(750))
		this.velocity = Vector.mult(direction, -1 * this.currentSpeed)

		// Set rotation
		this.rotation = Math.atan2(direction.y, direction.x) / Math.PI * 180

		// Cooldown
		this.cooldown = 600
		this.currentCooldown = Random.discrete(50, 150)

		// If coming from above
		const aboveAngle = global.horizontalAngleToCorner - 2
		if ( (-180 + aboveAngle) < this.rotation && this.rotation < -aboveAngle)
		{
			let twoSeconds = 120
			let comingFromTopDelay = twoSeconds * Math.sin(-this.rotation * Math.PI / 180)
			this.currentCooldown += comingFromTopDelay
		}
	}

	update()
	{
		// Check if on screen.
		this.isInBounds = Matter.Bounds.overlaps(this.body.bounds, screenBounds)

		// Movement.
		if (!isEqual(this.body.position, this.destination))
		{
			let speed = this.currentSpeed * (this.isSlowed() ? .5 : 1)
			if (distanceBetween(this.body.position, this.destination) > speed)
			{
				let velocity = Vector.mult(this.velocity, this.isSlowed() ? .5 : 1)
				Matter.Body.setPosition(this.body, Vector.add(this.body.position, velocity))
			}
			else
				Matter.Body.setPosition(this.body, this.destination)
		}

		else
		{
			// Shooting.
			if (this.currentCooldown <= 0)
			{
				if (!spawner.canSpawn()) return
				let vectorTowardsCenter = Vector.sub(screenCenter, this.body.position)
				let percOfVectorToCenter = scalePix(this.projSpawnDistance) / Vector.magnitude(vectorTowardsCenter)
				let spawnPosition = Vector.add(Vector.mult(vectorTowardsCenter, percOfVectorToCenter), this.body.position)
				this.children.push(factory.spawn(this.projectile, spawnPosition, this))
				this.currentCooldown = this.cooldown
			}
			else
				this.currentCooldown -= 1
		}
	}

	on_render()
	{
		if (this.isInBounds)
		{
			if (this.active)
			{
				// Update transform.
				shooterModel.transform.identity()
				shooterModel.transform.rotate(this.rotation)
				shooterModel.transform.translate(this.body.position.x, this.body.position.y)
				shooterModel.draw(Surface.Screen)
			}
			this.renderWordAndHealth()
		}
	}
}

export class Shooter2 extends Shooter
{
	constructor()
	{
		super()
		this.projectile = ShooterCube2
		this.projSpawnDistance = 70
	}

	reset(threat)
	{
		super.reset(threat)
		if (!this.active) return
		this.setHealth(600)
	}

	on_render()
	{
		super.on_render()
		if (this.isInBounds && this.active)
		{
			shooterArmorModel.transform.identity()
			shooterArmorModel.transform.translate(scalePix(-18), 0)
			shooterArmorModel.transform.rotate(this.rotation)
			shooterArmorModel.transform.translate(this.body.position.x, this.body.position.y)
			shooterArmorModel.draw(Surface.Screen)
		}
	}
}

export class Shooter3 extends Shooter
{
	constructor()
	{
		super()
		this.projectile = ShooterCube3
		this.projSpawnDistance = 80
	}

	reset(threat)
	{
		super.reset(threat)
		if (!this.active) return
		this.setHealth(1200)
	}

	on_render()
	{
		super.on_render()
		if (this.isInBounds && this.active)
		{
			shooterArmorModel.transform.identity()
			shooterArmorModel.transform.translate(scalePix(-18), 0)
			shooterArmorModel.transform.rotate(this.rotation)
			shooterArmorModel.transform.translate(this.body.position.x, this.body.position.y)
			shooterArmorModel.draw(Surface.Screen)

			shooterArmorModel.transform.identity()
			shooterArmorModel.transform.translate(scalePix(-30), 0)
			shooterArmorModel.transform.rotate(this.rotation)
			shooterArmorModel.transform.translate(this.body.position.x, this.body.position.y)
			shooterArmorModel.draw(Surface.Screen)
		}
	}
}

export class Shooter4 extends Shooter
{
	constructor()
	{
		super()
		this.projectile = ShooterCube4
		this.projSpawnDistance = 85
	}

	reset(threat)
	{
		super.reset(threat)
		if (!this.active) return
		this.setHealth(2400)
	}

	on_render()
	{
		if (this.isInBounds)
		{
			if (this.active)
			{
				shooterModel2.transform.identity()
				shooterModel2.transform.rotate(this.rotation)
				shooterModel2.transform.translate(this.body.position.x, this.body.position.y)
				shooterModel2.draw(Surface.Screen)

				shooterArmorModel.transform.identity()
				shooterArmorModel.transform.translate(scalePix(-22), 0)
				shooterArmorModel.transform.rotate(this.rotation)
				shooterArmorModel.transform.translate(this.body.position.x, this.body.position.y)
				shooterArmorModel.draw(Surface.Screen)

				shooterArmorModel.transform.identity()
				shooterArmorModel.transform.translate(scalePix(-34), 0)
				shooterArmorModel.transform.rotate(this.rotation)
				shooterArmorModel.transform.translate(this.body.position.x, this.body.position.y)
				shooterArmorModel.draw(Surface.Screen)
			}
			this.renderWordAndHealth()
		}
	}
}

export class Shooter5 extends Shooter
{
	constructor()
	{
		super()
		this.projectile = ShooterCube5
		this.projSpawnDistance = 85
	}

	reset(threat)
	{
		super.reset(threat)
		if (!this.active) return
		this.setHealth(7200)
	}

	on_render()
	{
		if (this.isInBounds)
		{
			if (this.active)
			{
				shooterModel2.transform.identity()
				shooterModel2.transform.rotate(this.rotation)
				shooterModel2.transform.translate(this.body.position.x, this.body.position.y)
				shooterModel2.draw(Surface.Screen)

				shooterArmorModel2.transform.identity()
				shooterArmorModel2.transform.translate(scalePix(-22), 0)
				shooterArmorModel2.transform.rotate(this.rotation)
				shooterArmorModel2.transform.translate(this.body.position.x, this.body.position.y)
				shooterArmorModel2.draw(Surface.Screen)
			}
			this.renderWordAndHealth()
		}
	}
}

export class ShooterCube extends Enemy
{
	constructor(size = 15)
	{
		super(scalePix(size))
		this.damage = 40
		this.wordOffset = scalePix(40)
		this.canSpawnPowerups = false

		// Charging particles.
		this.particles = []
		for (let i = 0; i < 10; i++)
			this.particles.push({
				active: false,
				pos: {x: 0, y: 0},
				opacity: 0,
				tween: new FastTween()
			})
	}

	reset(pos, parent)
	{
		this.cyphered = false
		this.clozeLayout = null
		this.clozeBox = null
		this.numMatchingLetters = 0
		this.numMatchingQuicktimeSymbols = 0
		this.refreshWord()
		this.active = true
		this.threat = 0
		this.overlapOpacity = 1
		this.rotation = 0
		Matter.Body.setPosition(this.body, pos)
		this.setHealth(200)
		this.parent = parent
		this.direction = Vector.normalise(Vector.sub(screenCenter, this.body.position))
		this.velocity = Vector.mult(this.direction, scalePix(.5))
		this.currentCharge = 420
		this.spawnParticles()
	}

	spawnParticles()
	{
		let particle = this.particles.find(part => !part.active)
		if (particle)
		{
			particle.active = true
			particle.pos = Vector.add(Vector.rotate({x: scalePix(Random.discrete(50, 70)), y: 0}, Random.uniform(0, Math.PI)), this.body.position)
			particle.opacity = 0
			particle.tween.easeIn([particle.pos.x, particle.pos.y, 0], [this.body.position.x, this.body.position.y, 1], t => {
				particle.pos.x = t[0]
				particle.pos.y = t[1]
				particle.opacity = t[2]
			}, 30)
				.then(() => particle.active = false)
		}
		Sphere.sleep(4).then(() => {
			if (this.running && this.active && this.currentCharge > 0)
				this.spawnParticles()
		})
	}

	update()
	{
		this.rotation += 2
		if (--this.currentCharge < 0)
		{
			// Move
			let velocity = Vector.mult(this.velocity, this.isSlowed() ? .5 : 1)
			let newPosition = Vector.add(this.body.position, velocity)
			Matter.Body.setPosition(this.body, newPosition)

			// Detect collisions.
			let collisions = detectCollisions(this.body, friendlyBodies)
			if (collisions.length > 0)
			{
				// Grab the first and ignore the rest
				const collision = collisions[0]
				let otherId = String(collision.bodyA.id == this.body.id ? collision.bodyB.id : collision.bodyA.id)
				friendlies[otherId].getHit(this.damage)
				factory.spawn(Impact, this.body.position.x, this.body.position.y);
				[...allWeapons, currentTurret].forEach(weap => weap.onEnemyDestroyed(this, null, false))
				this.destroy()
			}
		}
		else if (this.currentCharge == 0)
		{
			const isBossProjectile = this.parent && this.parent.constructor.name === "CerberusHead"
			if (!isBossProjectile && !spawner.canSpawn())
			{
				this.currentCharge = 15
				return
			}
			if (this.parent && this.parent.children)
			{
				const idx = this.parent.children.indexOf(this)
				if (idx >= 0) this.parent.children.splice(idx, 1)
			}
			Matter.World.add(physics.world, this.body)
			addHostile(this)
			this.currentCharge--
		}
	}

	on_render()
	{
		// Draw shape.
		if (this.active)
		{
			shooterCubeLayer1.transform.identity()
			shooterCubeLayer1.transform.scale(scalePix(15), scalePix(15))
			shooterCubeLayer1.transform.rotate(this.rotation)
			shooterCubeLayer1.transform.translate(this.body.position.x, this.body.position.y)
			shooterCubeLayer1.draw(Surface.Screen)
			if (this.currentCharge <= 0)
			{
				shooterCubeModel.transform.identity()
				shooterCubeModel.transform.scale(scalePix(10), scalePix(10))
				shooterCubeModel.transform.rotate(this.rotation)
				shooterCubeModel.transform.translate(this.body.position.x, this.body.position.y)
				shooterCubeModel.draw(Surface.Screen)
			}
		}

		// Draw word and health.
		if (this.currentCharge <= 0)
			this.renderWordAndHealth()

		// Draw charging particles.
		this.particles.forEach(part => {
			if (part.active)
				PrimNative.drawFilledCircle(Surface.Screen, part.pos.x, part.pos.y, scalePix(3), darkGray.fadeTo(part.opacity))
		})
	}
}

class ShooterCube2 extends ShooterCube
{
	constructor()
	{
		super(20)
		this.damage = 80
	}
	reset(pos, parent)
	{
		super.reset(pos, parent)
		this.setHealth(500)
	}
	on_render()
	{
		// Draw shape.
		if (this.active)
		{
			shooterCubeLayer2.transform.identity()
			shooterCubeLayer2.transform.scale(scalePix(20), scalePix(20))
			shooterCubeLayer2.transform.rotate(this.rotation)
			shooterCubeLayer2.transform.translate(this.body.position.x, this.body.position.y)
			shooterCubeLayer2.draw(Surface.Screen)
			if (this.currentCharge <= 0)
			{
				shooterCubeLayer1.transform.identity()
				shooterCubeLayer1.transform.scale(scalePix(15), scalePix(15))
				shooterCubeLayer1.transform.rotate(this.rotation)
				shooterCubeLayer1.transform.translate(this.body.position.x, this.body.position.y)
				shooterCubeLayer1.draw(Surface.Screen)

				shooterCubeModel.transform.identity()
				shooterCubeModel.transform.scale(scalePix(10), scalePix(10))
				shooterCubeModel.transform.rotate(this.rotation)
				shooterCubeModel.transform.translate(this.body.position.x, this.body.position.y)
				shooterCubeModel.draw(Surface.Screen)
			}
		}

		// Draw word and health.
		if (this.currentCharge <= 0)
			this.renderWordAndHealth()

		// Draw charging particles.
		this.particles.forEach(part => {
			if (part.active)
				PrimNative.drawFilledCircle(Surface.Screen, part.pos.x, part.pos.y, scalePix(3), darkGray.fadeTo(part.opacity))
		})
	}
}

class ShooterCube3 extends ShooterCube
{
	constructor()
	{
		super(20)
		this.damage = 160
	}
	reset(pos, parent)
	{
		super.reset(pos, parent)
		this.setHealth(1000)
	}
	on_render()
	{
		// Draw shape.
		if (this.active)
		{
			shooterCubeLayer2.transform.identity()
			shooterCubeLayer2.transform.scale(scalePix(20), scalePix(20))
			shooterCubeLayer2.transform.rotate(this.rotation)
			shooterCubeLayer2.transform.translate(this.body.position.x, this.body.position.y)
			shooterCubeLayer2.draw(Surface.Screen)
			if (this.currentCharge <= 0)
			{
				shooterCubeLayer1.transform.identity()
				shooterCubeLayer1.transform.scale(scalePix(15), scalePix(15))
				shooterCubeLayer1.transform.rotate(this.rotation)
				shooterCubeLayer1.transform.translate(this.body.position.x, this.body.position.y)
				shooterCubeLayer1.draw(Surface.Screen)

				shooterCubeModel2.transform.identity()
				shooterCubeModel2.transform.scale(scalePix(10), scalePix(10))
				shooterCubeModel2.transform.rotate(this.rotation)
				shooterCubeModel2.transform.translate(this.body.position.x, this.body.position.y)
				shooterCubeModel2.draw(Surface.Screen)
			}
		}

		// Draw word and health.
		if (this.currentCharge <= 0)
			this.renderWordAndHealth()

		// Draw charging particles.
		this.particles.forEach(part => {
			if (part.active)
				PrimNative.drawFilledCircle(Surface.Screen, part.pos.x, part.pos.y, scalePix(3), darkGray.fadeTo(part.opacity))
		})
	}
}

class ShooterCube4 extends ShooterCube
{
	constructor()
	{
		super(20)
		this.damage = 320
	}
	reset(pos, parent)
	{
		super.reset(pos, parent)
		this.setHealth(2000)
	}
	on_render()
	{
		// Draw shape.
		if (this.active)
		{
			shooterCubeLayer2.transform.identity()
			shooterCubeLayer2.transform.scale(scalePix(20), scalePix(20))
			shooterCubeLayer2.transform.rotate(this.rotation)
			shooterCubeLayer2.transform.translate(this.body.position.x, this.body.position.y)
			shooterCubeLayer2.draw(Surface.Screen)
			if (this.currentCharge <= 0)
			{
				shooterCubeLayer1.transform.identity()
				shooterCubeLayer1.transform.scale(scalePix(15), scalePix(15))
				shooterCubeLayer1.transform.rotate(this.rotation)
				shooterCubeLayer1.transform.translate(this.body.position.x, this.body.position.y)
				shooterCubeLayer1.draw(Surface.Screen)

				shooterCubeModel3.transform.identity()
				shooterCubeModel3.transform.scale(scalePix(10), scalePix(10))
				shooterCubeModel3.transform.rotate(this.rotation)
				shooterCubeModel3.transform.translate(this.body.position.x, this.body.position.y)
				shooterCubeModel3.draw(Surface.Screen)
			}
		}

		// Draw word and health.
		if (this.currentCharge <= 0)
			this.renderWordAndHealth()

		// Draw charging particles.
		this.particles.forEach(part => {
			if (part.active)
				PrimNative.drawFilledCircle(Surface.Screen, part.pos.x, part.pos.y, scalePix(3), darkGray.fadeTo(part.opacity))
		})
	}
}

class ShooterCube5 extends ShooterCube
{
	constructor()
	{
		super(20)
		this.damage = 320
	}
	reset(pos, parent)
	{
		super.reset(pos, parent)
		this.setHealth(6000)
	}
	on_render()
	{
		// Draw shape.
		if (this.active)
		{
			if (this.currentCharge > 0)
			{
				shooterCubeLayer2.transform.identity()
				shooterCubeLayer2.transform.scale(scalePix(20), scalePix(20))
				shooterCubeLayer2.transform.rotate(this.rotation)
				shooterCubeLayer2.transform.translate(this.body.position.x, this.body.position.y)
				shooterCubeLayer2.draw(Surface.Screen)
			}
			else
			{
				shooterCubeLayer3.transform.identity()
				shooterCubeLayer3.transform.scale(scalePix(20), scalePix(20))
				shooterCubeLayer3.transform.rotate(this.rotation)
				shooterCubeLayer3.transform.translate(this.body.position.x, this.body.position.y)
				shooterCubeLayer3.draw(Surface.Screen)

				shooterCubeModel3.transform.identity()
				shooterCubeModel3.transform.scale(scalePix(10), scalePix(10))
				shooterCubeModel3.transform.rotate(this.rotation)
				shooterCubeModel3.transform.translate(this.body.position.x, this.body.position.y)
				shooterCubeModel3.draw(Surface.Screen)
			}
		}

		// Draw word and health.
		if (this.currentCharge <= 0)
			this.renderWordAndHealth()
		
		// Draw charging particles.
		this.particles.forEach(part => {
			if (part.active)
				PrimNative.drawFilledCircle(Surface.Screen, part.pos.x, part.pos.y, scalePix(3), darkGray.fadeTo(part.opacity))
		})
	}
}
