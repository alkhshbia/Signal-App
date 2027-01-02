import { server, reset, as, IDS, cfg } from './fake-dhis2.mjs';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadConfig, saveConfig, defaultConfig } from '../src/config.js';
import { aiAvailable, aiChat, hostedProvider } from '../src/ai.js';
import { aiMayUse, reportFacts } from '../src/report-ai.js';
import { sources, neighbourTerms } from '../src/enrich.js';

beforeEach(() => reset());
const key = (k) => JSON.parse(server.store.get('signal-app/' + k));
const contact = { id: 'c1', name: 'Synthetic Person', email: 'person@example.org' };

test('contacts and typed addresses move out of the shared configuration and its history', async () => {
  const old = defaultConfig(); old.contacts = [contact]; old.rules[0].emails = 'typed@example.org';
  server.store.set('signal-app/config', JSON.stringify(old)); server.store.set('signal-app/config-history', JSON.stringify([old]));
  await loadConfig(); assert.equal(cfg()._movePrivate, true); await saveConfig(cfg(), 'x');
  assert.doesNotMatch(JSON.stringify([key('config'), key('config-history')]), /example\.org|Synthetic Person/);
  assert.deepEqual(key('contacts'), { contacts: [contact], ruleEmails: { [old.rules[0].id]: 'typed@example.org' } });
  assert.deepEqual(server.shared, ['contacts']);
  await loadConfig(); assert.equal(cfg()._movePrivate, false); assert.deepEqual(cfg().contacts, [contact]); assert.equal(cfg().rules[0].emails, 'typed@example.org');
  const { contacts, ...revision } = key('config-history')[0]; await saveConfig(revision, 'x'); assert.deepEqual(key('contacts').contacts, [contact]); // restoring a revision keeps them
});
test('someone who may not read the contacts still gets the configuration, and cannot wipe them', async () => {
  await saveConfig({ ...cfg(), contacts: [contact] }, 'x'); server.deny = 'contacts'; await loadConfig(); assert.deepEqual(cfg().contacts, []);
  await saveConfig(cfg(), 'x').catch(() => {}); server.deny = ''; assert.deepEqual(key('contacts').contacts, [contact]);
});
test('a new install has no country, time zone, neighbours, data set or AI provider, and writes in English', async () => {
  const c = defaultConfig(); assert.deepEqual([c.countryCode, c.timeZone, c.ibsDataSet, c.defaultLang, c.enrichNeighbours], ['', '', '', 'en', []]); assert.deepEqual(neighbourTerms(), []);
  for (const r of c.rules) assert.equal(c.templates.find(x => x.id === r.templateId).lang, 'en'); assert.equal(new Set(c.templates.map(x => x.id)).size, c.templates.length); assert.equal(c.templates.filter(x => x.lang === 'fr').length, 6);
  cfg().ai = { enabled: true }; assert.equal(await aiAvailable(), false); await assert.rejects(aiChat([]), /No AI provider/);
});
test('the notice names a hosted provider only while AI is on', () => { assert.equal(hostedProvider({ provider: 'openai', enabled: true }), 'OpenAI'); assert.equal(hostedProvider({ provider: 'openai' }), ''); assert.equal(hostedProvider({ provider: 'ollama', enabled: true }), ''); });
test('no source is called from the browser, whatever was saved', () => {
  cfg().enrichSources = [{ id: 'pubmed', mode: 'direct' }, { id: 'mine', type: 'rss', url: 'https://x.example.org', mode: 'direct' }]; assert.ok(sources().every(s => s.mode === 'route'));
  for (const f of fs.readdirSync(new URL('../src/', import.meta.url), { recursive: true }).filter(x => /\.jsx?$/.test(x))) assert.doesNotMatch(fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'), /fetch\(\s*[`'"]https?:/, f);
});
test('Draft with AI in Reports leaves out confidential signals and withholds titles unless allowed', () => {
  const open = { a: { title: 'Open title' } }, closed = { a: { title: 'Hidden', confidentiality: 'RESTRICTED' } };
  assert.deepEqual([open, closed].filter(aiMayUse({})), [open]); assert.equal([open, closed].filter(aiMayUse({ allowConfidential: true })).length, 2);
  const blocks = [{ type: 'table', head: ['Key'], rows: [[{ text: 'SIG-1 Open title' }]] }, { type: 'p', text: 'not sent' }];
  assert.equal(reportFacts(blocks, [open], {}), 'Key\nSIG-1 [title withheld]'); assert.equal(reportFacts(blocks, [open], { shareTitle: true }), 'Key\nSIG-1 Open title');
});
