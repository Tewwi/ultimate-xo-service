import test from 'node:test'
import assert from 'node:assert/strict'
import { newGame, play } from '../src/game/game.engine.js'

test('enforces turn, target, occupancy and revision without mutating rejected moves', () => {
  const g = newGame()
  play(g, 'X', 0, 3, 0)
  for (const args of [['X',3,2,1], ['O',1,2,1], ['O',3,2,0], ['O',3,9,1]] as const) {
    assert.throws(() => play(g, ...args))
  }
  play(g, 'O', 3, 0, 1)
  assert.throws(() => play(g, 'X', 0, 3, 2))
  assert.equal(g.ply, 2)
})

test('winning the destination board releases the next player', () => {
  const g = newGame()
  g.boards[2][0] = g.boards[2][1] = 'X'
  play(g, 'X', 2, 2, 0)
  assert.equal(g.results[2], 'X')
  assert.equal(g.target, null)
  assert.throws(() => play(g, 'O', 2, 3, 1))
})

test('three claimed boards end the match', () => {
  const g = newGame()
  g.results[0] = g.results[4] = 'X'
  g.boards[8][0] = g.boards[8][4] = 'X'
  play(g, 'X', 8, 8, 0)
  assert.equal(g.winner, 'X')
  assert.throws(() => play(g, 'O', 1, 0, 1))
})

test('a filled board and a fully closed macro board can both draw', () => {
  const g = newGame()
  g.results.fill('draw', 1)
  g.boards[0] = ['X','O','X','X','O','O','O','X',null]
  play(g, 'X', 0, 8, 0)
  assert.equal(g.results[0], 'draw')
  assert.equal(g.winner, 'draw')
})
