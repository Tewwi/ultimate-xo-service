const lines = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
]

function outcome(cells, mark) {
  if (lines.some(line => line.every(i => cells[i] === mark))) return mark
  return cells.every(Boolean) ? 'draw' : null
}

export function newGame() {
  return {
    boards: Array.from({ length: 9 }, () => Array(9).fill(null)),
    results: Array(9).fill(null),
    turn: 'X', target: null, winner: null, last: null, ply: 0,
  }
}

export function play(game, mark, board, cell, ply) {
  if (game.winner) throw new Error('Ván đấu đã kết thúc.')
  if (game.turn !== mark || game.ply !== ply) throw new Error('Lượt chơi đã thay đổi.')
  if (![board, cell].every(i => Number.isInteger(i) && i >= 0 && i < 9)) throw new Error('Ô không hợp lệ.')
  if ((game.target !== null && game.target !== board) || game.results[board] || game.boards[board][cell]) {
    throw new Error('Hãy chọn ô trống trên bàn được phép đánh.')
  }
  game.boards[board][cell] = mark
  game.results[board] = outcome(game.boards[board], mark)
  game.winner = outcome(game.results, mark)
  game.target = game.winner || game.results[cell] ? null : cell
  game.last = { board, cell }
  game.turn = mark === 'X' ? 'O' : 'X'
  game.ply++
}
