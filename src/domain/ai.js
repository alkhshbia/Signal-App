// AI providers through a DHIS2 route (/api/routes): the API key is stored server-side in the route's auth and is never
// returned to the browser or saved in the app configuration. Works with hosted models and local OpenAI-compatible servers.
import { get, rawRequest } from './api.js';
import { cfg } from './config.js';
import { looksBinary } from './routeBody.js';

export const AI_ROUTE_CODE = 'sig-ai';
export const PROVIDERS = {
  deepseek: { label: 'DeepSeek', endpoint: 'https://api.deepseek.com/chat/completions', model: 'deepseek-chat', format: 'openai', auth: 'bearer', models: ['deepseek-chat', 'deepseek-reasoner'] },
  openai: { label: 'OpenAI', endpoint: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini', format: 'openai', auth: 'bearer', models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1'] },
  anthropic: { label: 'Anthropic Claude', endpoint: 'https://api.anthropic.com/v1/messages', model: 'claude-sonnet-4-5', format: 'anthropic', auth: 'x-api-key', models: ['claude-sonnet-4-5', 'claude-haiku-4-5', 'claude-opus-4-1'] },
  gemini: { label: 'Google Gemini', endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', model: 'gemini-2.5-flash', format: 'openai', auth: 'bearer', models: ['gemini-2.5-flash', 'gemini-2.5-pro'] },
  mistral: { label: 'Mistral AI', endpoint: 'https://api.mistral.ai/v1/chat/completions', model: 'mistral-small-latest', format: 'openai', auth: 'bearer', models: ['mistral-small-latest', 'mistral-large-latest'] },
  azure: { label: 'Azure OpenAI', endpoint: 'https://YOUR-RESOURCE.openai.azure.com/openai/deployments/YOUR-DEPLOYMENT/chat/completions?api-version=2024-10-21', model: '', format: 'openai', auth: 'api-key', models: [] },
  openrouter: { label: 'OpenRouter', endpoint: 'https://openrouter.ai/api/v1/chat/completions', model: 'deepseek/deepseek-chat', format: 'openai', auth: 'bearer', models: [] },
  groq: { label: 'Groq', endpoint: 'https://api.groq.com/openai/v1/chat/completions', model: 'llama-3.3-70b-versatile', format: 'openai', auth: 'bearer', models: [] },
  ollama: { label: 'Local – Ollama', endpoint: 'http://localhost:11434/v1/chat/completions', model: 'llama3.1', format: 'openai', auth: 'none', models: [], local: true },
  lmstudio: { label: 'Local – LM Studio / vLLM', endpoint: 'http://localhost:1234/v1/chat/completions', model: 'local-model', format: 'openai', auth: 'none', models: [], local: true },
  custom: { label: 'Other OpenAI-compatible', endpoint: 'https://', model: '', format: 'openai', auth: 'bearer', models: [] }
};

// App Hub review: no provider is selected by default; an administrator picks one (a local server or a hosted service).
export function aiCfg() { return { provider: '', routeCode: AI_ROUTE_CODE, model: '', temperature: 0.2, maxTokens: 1500, enabled: false, ...(cfg().ai || {}) }; }

/** The label of the hosted (external) provider AI is turned on with, or '' when AI is off or runs on a local server. */
export function aiExternalProvider(c = aiCfg()) {
  if (!c || !c.enabled || !c.provider) {return '';}
  const p = PROVIDERS[c.provider] || PROVIDERS.custom;
  return p.local ? '' : p.label;
}

let routeIdCache = {};
export async function findRoute(code) {
  if (routeIdCache[code]) {return routeIdCache[code];}
  const r = await get(`/routes?filter=code:eq:${encodeURIComponent(code)}&fields=id,code,name,url,disabled&paging=false`);
  const x = (r.routes || r || [])[0]; if (x) {routeIdCache[code] = x;} return x || null;
}
export function clearRouteCache() { routeIdCache = {}; }

// G-08: the app never creates or edits the AI route or its key. This describes the route a DHIS2 administrator creates.
export function aiRouteSpec(provider, endpoint) {
  const p = PROVIDERS[provider] || PROVIDERS.custom;
  const header = p.auth === 'bearer' ? 'Authorization: Bearer <key>' : p.auth === 'x-api-key' ? 'x-api-key: <key>' : p.auth === 'api-key' ? 'api-key: <key>' : '';
  return { code: AI_ROUTE_CODE, url: endpoint || p.endpoint, authHeader: header, extraHeaders: p.format === 'anthropic' ? 'anthropic-version: 2023-06-01' : '', timeoutSeconds: 60 };
}

export async function aiAvailable() {
  const c = aiCfg(); if (!c.enabled || !c.provider) {return false;}
  try { const route = await findRoute(c.routeCode || AI_ROUTE_CODE); return !!route && !route.disabled; } catch { return false; }
}

// messages: [{role:'system'|'user'|'assistant', content}]
export async function aiChat(messages, { maxTokens, json = false, temperature } = {}) {
  const c = aiCfg(); if (!c.provider) {throw new Error('AI is not configured (no provider selected).');}
  const p = PROVIDERS[c.provider] || PROVIDERS.custom;
  const route = await findRoute(c.routeCode || AI_ROUTE_CODE); if (!route) {throw new Error('AI is not configured (no route ' + (c.routeCode || AI_ROUTE_CODE) + ').');}
  if (route.disabled) {throw new Error('AI route is disabled.');}
  const model = c.model || p.model; const mt = maxTokens || c.maxTokens || 1500; const temp = temperature ?? c.temperature ?? 0.2;
  let body;
  if (p.format === 'anthropic' && (c.routeCode || AI_ROUTE_CODE) === AI_ROUTE_CODE) {
    const sys = messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n');
    body = { model, max_tokens: mt, temperature: temp, system: sys || undefined, messages: messages.filter(m => m.role !== 'system') };
  } else {
    body = { model: model || undefined, messages, temperature: temp, max_tokens: mt };
    if (json && ['deepseek', 'openai', 'mistral', 'groq', 'azure'].includes(c.provider)) {body.response_format = { type: 'json_object' };}
  }
  const t0 = Date.now();
  let j;
  try {
    j = await rawRequest('POST', `/routes/${route.id}/run`, body);
  } catch (e) {
    throw new Error(`AI ${e.status || ''}: ${(e.body && (e.body.error && (e.body.error.message || e.body.error) || e.body.message)) || e.message}`);
  }
  if (typeof j === 'string') {throw new Error('AI reply was not JSON' + (looksBinary(j) ? ' (garbled: the server passed a compressed reply on as text)' : '') + ': ' + j.slice(0, 80).replace(/[^\x20-\x7e]/g, '.'));}
  const text = j ? (j.choices ? (j.choices[0].message || {}).content : j.content ? j.content.map(x => x.text || '').join('') : j.output_text || '') : '';
  return { text: text || '', model: (j && j.model) || model, provider: c.provider, ms: Date.now() - t0, usage: j && j.usage };
}

// Parse a JSON answer even when wrapped in a code fence or followed by text.
export function parseJsonLoose(s) {
  if (!s) {return null;} try { return JSON.parse(s); } catch { /* ignore parse errors */ }
  const m = String(s).match(/```(?:json)?\s*([\s\S]*?)```/); if (m) { try { return JSON.parse(m[1]); } catch { /* ignore parse errors */ } }
  const a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a > -1 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch { /* ignore parse errors */ } }
  return null;
}
