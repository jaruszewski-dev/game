#!/usr/bin/env node
// Jedyny sposób, w jaki fabryka zmienia tablicę Trello.
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const BOARD = 'KQm4kVkI';
export const LISTS = ['Backlog', 'To Do', 'In progress', 'Testing', 'Blocked', 'Done'];
const USAGE = `użycie:
  trello.mjs cards <lista>
  trello.mjs show <karta>
  trello.mjs create <lista> <tytuł> [plik-z-opisem]
  trello.mjs update <karta> <plik-z-opisem>
  trello.mjs move <karta> <lista>
  trello.mjs comment <karta> <tekst>`;

export function findList(lists, name) {
  const found = lists.find((l) => l.name.toLowerCase() === name.toLowerCase());
  if (!found) throw new Error(`Nie ma listy "${name}". Dostępne: ${lists.map((l) => l.name).join(', ')}`);
  return found;
}

function env(name) {
  if (process.env[name]) return process.env[name];
  const file = new URL('../.env', import.meta.url);
  const line = existsSync(file)
    ? readFileSync(file, 'utf8').split('\n').find((l) => l.startsWith(`${name}=`))
    : undefined;
  const value = line?.slice(name.length + 1).trim();
  if (!value) throw new Error(`Brak ${name} w środowisku i w .env`);
  return value;
}

async function api(method, path, params = {}) {
  const url = new URL(`https://api.trello.com/1/${path}`);
  const init = {
    method,
    headers: {
      Authorization: `OAuth oauth_consumer_key="${env('TRELLO_API_KEY')}", oauth_token="${env('TRELLO_TOKEN')}"`,
    },
  };
  if (method === 'GET') url.search = new URLSearchParams(params).toString();
  else init.body = new URLSearchParams(params);
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`Trello ${res.status}: ${await res.text()}`);
  return res.json();
}

const boardLists = () => api('GET', `boards/${BOARD}/lists`, { fields: 'name' });

async function ownCard(id) {
  const [card, board] = await Promise.all([
    api('GET', `cards/${id}`, { fields: 'name,desc,idBoard,idList,shortLink,url' }),
    api('GET', `boards/${BOARD}`, { fields: 'id' }),
  ]);
  if (card.idBoard !== board.id) throw new Error('Karta spoza tablicy projektu');
  return card;
}

async function main([command, a, b, c]) {
  if (command === 'cards' && a) {
    const list = findList(await boardLists(), a);
    const cards = await api('GET', `lists/${list.id}/cards`, { fields: 'name,shortLink' });
    for (const card of cards) console.log(`${card.shortLink}\t${card.name}`);
  } else if (command === 'show' && a) {
    const card = await ownCard(a);
    const actions = await api('GET', `cards/${card.shortLink}/actions`, { filter: 'commentCard' });
    console.log(`# ${card.name}\n${card.url}\n\n${card.desc}\n\n## Komentarze`);
    for (const action of actions.reverse()) console.log(`- ${action.date} ${action.data.text}`);
  } else if (command === 'create' && a && b) {
    const list = findList(await boardLists(), a);
    const desc = c ? readFileSync(c, 'utf8') : '';
    const card = await api('POST', 'cards', { idList: list.id, name: b, desc, pos: 'bottom' });
    console.log(card.shortLink);
  } else if (command === 'update' && a && b) {
    const card = await ownCard(a);
    await api('PUT', `cards/${card.shortLink}`, { desc: readFileSync(b, 'utf8') });
    console.log(`${card.shortLink} zaktualizowana`);
  } else if (command === 'move' && a && b) {
    const card = await ownCard(a);
    const list = findList(await boardLists(), b);
    await api('PUT', `cards/${card.shortLink}`, { idList: list.id });
    console.log(`${card.shortLink} -> ${list.name}`);
  } else if (command === 'comment' && a && b) {
    const card = await ownCard(a);
    await api('POST', `cards/${card.shortLink}/actions/comments`, { text: b });
    console.log('ok');
  } else {
    throw new Error(USAGE);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
