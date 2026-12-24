import { Poet } from './poet.js'
import { Cypher } from './cypher.js'
import { Cerberus } from './cerberus.js'
import { Jormungandr } from './jormungandr.js'
import { Random } from 'sphere-runtime'
import { Gemini } from './gemini.js'

export function calcBossHealth(minBase, dpsWindowMs)
{
	const elapsed = Math.max(1, timeElapsed || 1)
	const dpsScaled = Math.ceil((totalDamage * dpsWindowMs) / elapsed)
	return Math.max(minBase, dpsScaled)
}

export function getBossSpawnPosition()
{
	return Vector.create(
		Random.sample([0, Surface.Screen.width]),
		Random.uniform(Surface.Screen.height * .25, Surface.Screen.height * .75)
	)
}

export function currentBossType()
{
    switch(missionTier)
    {
        // case 1: return Cerberus
        case 1: return Random.chance(.5) ? Gemini : Cerberus
        case 2: return Random.chance(.5) ? Cypher : Jormungandr
        case 3: return Poet
        default: return Poet
    }
}