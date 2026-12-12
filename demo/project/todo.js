#!/usr/bin/env node
// A tiny todo list kept in todos.json.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const FILE = new URL('./todos.json', import.meta.url);
const load = () => (existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : []);
const save = (todos) => writeFileSync(FILE, `${JSON.stringify(todos, null, 2)}\n`);

const [command, ...rest] = process.argv.slice(2);
const todos = load();

switch (command) {
  case 'add':
    todos.push({ text: rest.join(' '), done: false });
    save(todos);
    break;
  case 'done':
    todos[Number(rest[0]) - 1].done = true;
    save(todos);
    break;
  case 'list':
  default:
    todos.forEach((t, i) => console.log(`${i + 1}. [${t.done ? 'x' : ' '}] ${t.text}`));
}
