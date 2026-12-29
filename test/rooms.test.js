import test from 'node:test'
import assert from 'node:assert/strict'
import { createRoomService } from '../src/rooms/rooms.service.js'

function fixture() {
  const { dispatch } = createRoomService()
  const host = dispatch('POST', '/rooms', null, { name: 'An' })
  const path = '/rooms/' + host.code
  const guest = dispatch('POST', path + '/join', null, { name: 'Bình' })
  const viewer = dispatch('POST', path + '/join', null, { name: 'Chi', role: 'spectator' })
  const call = (who, action, data = {}) => dispatch(action ? 'POST' : 'GET',
    path + (action ? '/' + action : ''), 'Bearer ' + who.token, { round: 1, ...data })
  return { host, guest, viewer, call }
}

test('lobby preserves seats and spectators, authenticates reads and shares room-only chat', () => {
  const { host, guest, viewer, call } = fixture()
  assert.equal(call(viewer).members.length, 3)
  assert.throws(() => call(host, 'join'))
  assert.throws(() => call(viewer, 'ready'))
  assert.throws(() => call(host, 'move', { board: 0, cell: 0, ply: 0 }))
  assert.throws(() => call({ token: 'unknown' }))
  assert.throws(() => call(guest, 'chat', { text: ' ' }))
  assert.throws(() => call(guest, 'chat', { text: 'x'.repeat(501) }))
  const sent = call(viewer, 'chat', { text: ' Cố lên! ' }).message
  assert.equal(sent.participantName, 'Chi')
  assert.equal(sent.text, 'Cố lên!')
  assert.deepEqual(call(host).messages, [sent])
  assert.deepEqual(call(guest).messages, [sent])
  assert.ok(!JSON.stringify(call(viewer)).includes(host.token))
  assert.deepEqual(fixture().host.messages, [])
})

test('finish a legal match, chat after the result and start the next round by mutual vote', () => {
  const { host, guest, viewer, call } = fixture()
  assert.equal(call(host, 'ready').phase, 'lobby')
  let state = call(guest, 'ready')
  assert.equal(state.phase, 'playing')
  while (!state.game.winner) {
    const g = state.game
    const board = g.target ?? g.results.indexOf(null)
    state = call(g.turn === 'X' ? host : guest, 'move', { board, cell: g.boards[board].indexOf(null), ply: g.ply })
  }
  assert.equal(state.phase, 'finished')
  call(host, 'chat', { text: 'Chơi nữa nhé?' })
  call(host, 'rematch')
  assert.equal(call(host, 'rematch').votes.length, 1)
  assert.throws(() => call(viewer, 'rematch'))
  state = call(guest, 'rematch')
  assert.equal(state.round, 2)
  assert.equal(state.game.ply, 0)
  assert.throws(() => call(host, 'move', { board: 0, cell: 0, ply: 0 }))
  assert.equal(call(viewer).messages.length, 1)
})

test('leaving revokes membership, frees the guest seat and closing the room ends all sessions', () => {
  const { host, guest, viewer, call } = fixture()
  call(host, 'ready')
  call(guest, 'ready')
  call(guest, 'leave')
  assert.throws(() => call(guest))
  assert.equal(call(host).phase, 'lobby')
  assert.equal(call(host).members[0].ready, false)
  assert.equal(call(host, 'join', { name: 'Duy' }).mark, 'O')
  call(host, 'leave')
  assert.throws(() => call(viewer))
})
