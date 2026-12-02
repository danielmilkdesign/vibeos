const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');

function mount(collections, saveLead = async value => { collections.vibe_leads = value; }, { role = 'ADMINISTRADOR', saveOpp = async value => { collections.vibe_opps = value; } } = {}) {
  const slots = []; let cursor = 0; const writes = [];
  const hooks = { ...React, useState(initial) {
    const i = cursor++;
    if (!(i in slots)) slots[i] = initial;
    return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
  } };
  const cache = {};
  function load(file) {
    if (cache[file]) return cache[file];
    const mod = { exports: {} };
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    } }).outputText;
    new Function('require', 'module', 'exports', code)(id => {
      if (id === 'react') return hooks;
      if (id.endsWith('auth-context')) return { useAuth: () => ({ user: { name: 'Operador', role } }) };
      if (id.endsWith('crm-store')) return { getStoredData: (key, fallback) => collections[key] ?? fallback };
      if (id.endsWith('crm-client')) return { useCrmCollection: (key, fallback) => [collections[key] ?? fallback, async value => {
        writes.push(key);
        if (key === 'vibe_leads') await saveLead(value);
        else if (key === 'vibe_opps') await saveOpp(value);
        else collections[key] = value;
      }] };
      if (id.startsWith('.')) {
        const base = path.resolve(path.dirname(file), id);
        return load(fs.existsSync(base + '.ts') ? base + '.ts' : base + '.tsx');
      }
      return require(id);
    }, mod, mod.exports);
    return cache[file] = mod.exports;
  }
  const Page = load(path.resolve(__dirname, '../app/pipeline/page.tsx')).default;
  return { render: () => { cursor = 0; return Page(); }, writes };
}
function elements(tree, type) {
  const found = [];
  function walk(node) {
    if (!React.isValidElement(node)) return;
    if (node.type === type) found.push(node);
    React.Children.forEach(node.props.children, walk);
  }
  walk(tree);
  return found;
}
function button(tree, label) {
  return elements(tree, 'button').find(node => React.Children.toArray(node.props.children).some(child => child === label));
}
const opp = { id: 'opp-1', leadId: 'lead-1', companyName: 'Aurora', title: 'Diagnóstico', estimatedValue: 500, stage: 'QUALIFICADO', ownerName: 'Operador' };
const lead = { id: 'lead-1', status: 'DIAGNOSTICO_GERADO', nomeEmpresa: 'Aurora', updatedAt: '2026-01-01', analysis: {
  textoAbordagem: 'Olá Aurora', linkWhatsApp: 'https://wa.me/5511999999999?text=Ol%C3%A1', itens: [],
} };

test('matched analysis exposes prepared text and WhatsApp link without changing CRM', () => {
  const page = mount({ vibe_opps: [opp], vibe_leads: [lead] });
  const tree = page.render();
  assert.ok(button(tree, 'Copiar texto'));
  const link = elements(tree, 'a').find(a => React.Children.toArray(a.props.children).includes('Abrir WhatsApp'));
  assert.equal(link?.props.href, lead.analysis.linkWhatsApp);
  assert.deepEqual(page.writes, []);
});

test('explicit confirmation updates only matching lead status and preserves edits and opportunity stage', async () => {
  const other = { ...lead, id: 'lead-2', status: 'LEAD_NOVO' };
  const collections = { vibe_opps: [opp], vibe_leads: [lead, other] };
  const page = mount(collections);
  button(page.render(), 'Confirmar envio').props.onClick();
  assert.deepEqual(page.writes, [], 'opening confirmation does not persist');
  assert.ok(elements(page.render(), 'div').some(node => node.props.role === 'dialog'), 'confirmation dialog is visible');
  await button(page.render(), 'Sim, confirmar envio').props.onClick();
  assert.deepEqual(page.writes, ['vibe_leads']);
  assert.equal(collections.vibe_leads[0].status, 'ABORDADO_WHATSAPP');
  assert.equal(collections.vibe_leads[0].analysis, lead.analysis);
  assert.equal(collections.vibe_leads[1], other);
  assert.equal(collections.vibe_opps[0], opp);
});

test('copying prepared text does not mark the lead approached or write any collection', async () => {
  const collections = { vibe_opps: [opp], vibe_leads: [lead] };
  const page = mount(collections);
  const previous = global.navigator;
  const copied = [];
  Object.defineProperty(global, 'navigator', { configurable: true, value: { clipboard: { writeText: async text => copied.push(text) } } });
  try {
    await button(page.render(), 'Copiar texto').props.onClick();
    assert.deepEqual(copied, ['Olá Aurora']);
    assert.deepEqual(page.writes, []);
    assert.equal(collections.vibe_leads[0].status, 'DIAGNOSTICO_GERADO');
    assert.ok(elements(page.render(), 'p').some(node => node.props.role === 'status' && /não foi confirmado/.test(node.props.children)));
  } finally {
    Object.defineProperty(global, 'navigator', { configurable: true, value: previous });
  }
});

test('failed versioned lead write keeps confirmation open and shows the conflict without marking approached', async () => {
  const collections = { vibe_opps: [opp], vibe_leads: [lead] };
  const page = mount(collections, async () => { throw Error('Conflito de versão'); });
  button(page.render(), 'Confirmar envio').props.onClick();
  await button(page.render(), 'Sim, confirmar envio').props.onClick();
  assert.equal(collections.vibe_leads[0].status, 'DIAGNOSTICO_GERADO');
  assert.ok(elements(page.render(), 'div').some(node => node.props.role === 'dialog'));
  assert.ok(elements(page.render(), 'p').some(node => node.props.role === 'alert' && /Conflito de versão/.test(node.props.children)));
});

test('limpeza confirma a coluna inteira, remove etapas qualificadas e preserva os cadastros e demais etapas', async () => {
  const legacy = { ...opp, id: 'legacy', companyName: 'Outra empresa', stage: 'LEAD_NOVO' };
  const scheduled = { ...opp, id: 'scheduled', stage: 'ANALISE_AGENDADA' };
  const companies = [{ id: 'company-1', name: 'Aurora' }];
  const collections = { vibe_opps: [opp, legacy, scheduled], vibe_leads: [lead], vibe_companies: companies };
  const page = mount(collections);
  elements(page.render(), 'input').find(node => node.props.placeholder?.startsWith('Buscar')).props.onChange({ target: { value: 'Aurora' } });
  const previousWindow = global.window;
  let accepted = false;
  global.window = { confirm(message) {
    assert.match(message, /2 oportunidades/);
    assert.match(message, /independentemente dos filtros/);
    return accepted;
  } };
  try {
    const action = () => button(page.render(), 'Limpar qualificados');
    assert.ok(action(), 'controle Limpar qualificados deve aparecer');
    await action().props.onClick();
    assert.deepEqual(page.writes, []);
    accepted = true;
    await action().props.onClick();
    assert.deepEqual(page.writes, ['vibe_opps']);
    assert.deepEqual(collections.vibe_opps, [scheduled]);
    assert.deepEqual(collections.vibe_leads, [lead]);
    assert.deepEqual(collections.vibe_companies, companies);
    assert.equal(action().props.disabled, true);
    assert.ok(elements(page.render(), 'p').some(node => node.props.role === 'status' && node.props.children === '2 oportunidades removidas do Pipeline.'));
  } finally { global.window = previousWindow; }
});


test('limpeza não aparece para quem não pode gravar no Pipeline', () => {
  const page = mount({ vibe_opps: [opp] }, undefined, { role: 'OPERACOES' });
  assert.equal(button(page.render(), 'Limpar qualificados'), undefined);
});

test('limpeza rejeitada mantém as oportunidades e permite nova tentativa', async () => {
  const collections = { vibe_opps: [opp] };
  const page = mount(collections, undefined, { saveOpp: async () => { throw new Error('A coleção mudou. Recarregue antes de tentar novamente.'); } });
  const previousWindow = global.window;
  global.window = { confirm: () => true };
  try {
    await button(page.render(), 'Limpar qualificados').props.onClick();
    assert.deepEqual(collections.vibe_opps, [opp]);
    assert.ok(elements(page.render(), 'p').some(node => node.props.role === 'alert' && node.props.children.includes('A coleção mudou')));
    assert.equal(button(page.render(), 'Limpar qualificados').props.disabled, false);
  } finally { global.window = previousWindow; }
});
