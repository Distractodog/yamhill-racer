import { Scores } from './scores.mjs';

// Same handler as the Worker, with serialized in-memory writes per course.
export function memoryBoard() {
  const storage = new Map();
  storage.put = storage.set;
  let pending = Promise.resolve();
  storage.transaction = fn => {
    const result = pending.then(() => fn(storage));
    pending = result.catch(() => {});
    return result;
  };
  return new Scores({ storage });
}

const boards = new Map();
export async function localScores(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const course = url.searchParams.get('course');
  const board = boards.get(course) ?? memoryBoard();
  const response = await board.fetch(new Request(url, { method:req.method,
    ...(req.method === 'POST' && {body:req, duplex:'half'}) }));
  if (response.ok) boards.set(course, board);
  res.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text());
}
