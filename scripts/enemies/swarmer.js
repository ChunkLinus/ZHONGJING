import { Random, Matter } from 'sphere-runtime'
import { calcRandomInboundsDistance } from './enemyMovement.js'
import { Enemy } from './enemy.js'
import { SwarmerChild } from './swarmerChild.js'

export class Swarmer extends Enemy
{
	static getName() { return localize("enemy_swarmer_title") }
	static getDesc() { return localize("enemy_swarmer_desc") }
	static isElite() { return true }

	constructor()
	{
		super(scalePix(22))

		this.isInBounds = false

		// Define consts.
		this.isElite = true
		this.isBlocker = true
		this.minSpeed = scalePix(.5)
		this.maxSpeed = scalePix(.11)
		this.experience = 40
		this.wordOffset = scalePix(50)
	}

	reset(threat)
	{
		this.minSpeed = scalePix(.25)
		this.maxSpeed = scalePix(.5)

		// Call superclass reset.
		super.reset(threat)
		if (!this.active) return

		// Reset vars.
		this.setHealth(2000)
		this.isInBounds = false

		// First destination.
		let direction = Vector.normalise(Vector.sub(this.body.position, screenCenter))
		this.destination = calcRandomInboundsDistance(direction, scalePix(500), scalePix(750))
		this.velocity = Vector.mult(direction, -1 * this.currentSpeed)
		this.atDestination = false

		// Cooldown.
		this.cooldown = 400
		this.currentCooldown = Random.discrete(50, 100)

		// Spawn children.
		for (let i = 0; i < 10; i++)
			this.children.push (
				factory.spawn (
					SwarmerChild,
					Random.uniform(this.body.position.x, scalePix(5)),
					Random.uniform(this.body.position.y, scalePix(5)),
					this
				)
			)
	}

	update()
	{
		// Movement.
		if (!this.atDestination)
		{
			const speed = this.currentSpeed * (this.isSlowed() ? .5 : 1)
			const velocity = Vector.mult(this.velocity, this.isSlowed() ? .5 : 1)
			if (distanceBetween(this.body.position, this.destination) > speed)
				Matter.Body.setPosition(this.body, Vector.add(this.body.position, velocity))
			else
			{
				this.atDestination = true
				Matter.Body.setPosition(this.body, this.destination)
			}
		}

		// Check if on-screen.
		this.isInBounds = Matter.Bounds.overlaps(this.body.bounds, screenBounds)

		// Shooting.
		if (this.currentCooldown <= 0)
		{
			let jar = [...this.children]
			for (let i = 0; i < Random.discrete(2, 3); i++)
			{
				if (!spawner.canSpawn() || jar.length === 0) break
				let chosen = Random.sample(jar)
				chosen.spawnActive()
				jar = jar.filter(v => v != chosen)
			}
			this.currentCooldown = this.cooldown
		}
		else if (this.atDestination)
		{
			this.currentCooldown -= 1
		}
	}

	on_render()
	{
		if (this.isInBounds)
		{
			if (this.active)
			{
				swarmerModel.transform.identity()
				swarmerModel.transform.translate(this.body.position.x, this.body.position.y)
				swarmerModel.draw(Surface.Screen)
			}
			this.renderWordAndHealth()
		}
	}
}
