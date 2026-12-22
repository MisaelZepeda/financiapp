// Contraste de los colores base en cada estilo, tema y acento (WCAG AA: 4.5 a 1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const leer = (f) => readFileSync(new URL(`../css/${f}.css`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const reglas = (f) => [...leer(f).matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => m[1].includes(':root'))
    .map(m => ({ selectores: m[1].split(',').map(s => s.trim()), vars: Object.fromEntries([...m[2].matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(v => [v[1], v[2]])) }));
const HOJAS = { neumorfico: 'neumorfismo', papercut: 'papercut', cristal: 'cristal', clasico: 'clasico' };
const BASE = reglas('tokens');

// Especificidad del primer selector que aplica, o -1.
function aplica(sel, activo) {
    if (!/^:root(\[[^\]]+\]|:not\(\[[^\]]+\]\))*$/.test(sel)) return -1;
    const conds = [...sel.matchAll(/(:not\()?\[data-(\w+)(?:="(\w+)")?\]/g)];
    return conds.every(([, no, k, v]) => (v ? activo[k] === v : !!activo[k]) !== !!no) ? conds.length : -1;
}
function colores(activo) {
    return Object.assign({}, ...[...BASE, ...reglas(HOJAS[activo.estilo])]
        .map((r, i) => ({ i, n: Math.max(...r.selectores.map(s => aplica(s, activo))), v: r.vars })).filter(r => r.n >= 0)
        .sort((a, b) => a.n - b.n || a.i - b.i).map(r => r.v));
}
const rgb = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const luz = (c) => c.map(v => v / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const contraste = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const suave = (a, b) => a.map((v, i) => v * 0.12 + b[i] * 0.88);

test('textos y botones se leen en los cuatro estilos, claro y oscuro, con cualquier acento', () => {
    const fallas = [];
    for (const estilo of Object.keys(HOJAS)) for (const theme of ['light', 'dark']) for (const accent of [null, 'azul', 'violeta', 'laton', 'cobre', 'menta', 'cielo']) {
        const t = colores({ estilo, theme, accent });
        const c = (k) => rgb(t['--' + k]);
        const fondos = ['bg', 'surface', 'surface-2', 'surface-3'].filter(k => t['--' + k].startsWith('#'));   // el cristal usa capas translúcidas
        const ver = (n, a, b) => { const r = contraste(a, b); if (r < 4.5) fallas.push(`${estilo}/${theme}/${accent} ${n}: ${r.toFixed(2)}`); };
        fondos.forEach(f => ['text', 'text-2', 'muted'].forEach(k => ver(`${k} en ${f}`, c(k), c(f))));
        fondos.filter(f => f !== 'surface-3').forEach(f => ['pos', 'neg', 'warn', 'info', 'accent-ink'].forEach(k => ver(`${k} en ${f}`, c(k), c(f))));
        ['pos', 'neg', 'warn'].forEach(k => ver(`${k} en su etiqueta`, c(k), suave(c(k), c('surface'))));
        ver('accent-ink en su etiqueta', c('accent-ink'), suave(c('accent'), c('surface')));
        ver('texto sobre el acento', c('on-accent'), c('accent'));
        ver('texto sobre rojo', c('on-neg'), c('neg'));
    }
    assert.deepEqual(fallas, []);
});
