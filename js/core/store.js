// Estado único de la app. Los datos llegan completos desde la base (o del
// modo demo) con setDatos(); todo lo derivado (saldos, avisos, listas
// ordenadas) se calcula bajo demanda y se memoriza por versión.

import { calcularSaldos, patrimonio, porCobrar, msiPorVenir } from '../domain/saldos.js';
import { construirAvisos } from '../domain/notificaciones.js';
import { categoriasDelMes } from '../domain/topes.js';
import { metasConCuentas } from '../domain/apartados.js';
import { mesKey } from '../domain/fechas.js';

const listeners = new Set();

export const store = {
    usuario: null,      // { uid, email } o null
    demo: false,
    cargado: false,
    version: 0,
    datos: vacio(),
    ui: { privacidad: false },
};

function vacio() {
    return { meta: null, perfil: {}, ajustes: {}, cuentas: {}, categorias: {}, transacciones: {}, metas: {}, recurrentes: {}, plantillas: {}, retos: {}, notifDescartadas: {}, porRevisar: {}, topes: {} };
}

// Asegura objetos y que cada elemento tenga su id (la clave de Firebase).
function normalizar(d = {}) {
    const out = vacio();
    Object.keys(out).forEach(k => { if (d[k] != null) out[k] = d[k]; });
    ['cuentas', 'categorias', 'transacciones', 'metas', 'recurrentes', 'plantillas', 'retos', 'porRevisar'].forEach(k => {
        const col = {};
        Object.entries(out[k] || {}).forEach(([id, v]) => { if (v) col[id] = { ...v, id }; });
        out[k] = col;
    });
    return out;
}

export function setDatos(d) {
    store.datos = normalizar(d);
    store.cargado = true;
    store.version++;
    memo.clear();
    emitir();
}

export function setUi(cambios) {
    Object.assign(store.ui, cambios);
    emitir();
}

export function suscribir(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emitir() { listeners.forEach(fn => fn(store)); }

// ---------- Selectores memorizados ----------
const memo = new Map();
function memorizar(clave, fn) {
    if (!memo.has(clave)) memo.set(clave, fn());
    return memo.get(clave);
}

const ORDEN_TIPO = { debito: 0, efectivo: 1, credito: 2 };

export const sel = {
    cuentas: () => memorizar('cuentas', () => Object.values(store.datos.cuentas)
        .sort((a, b) => (ORDEN_TIPO[a.tipo] ?? 3) - (ORDEN_TIPO[b.tipo] ?? 3) || (sel.saldos()[b.id] || 0) - (sel.saldos()[a.id] || 0))),
    cuenta: (id) => store.datos.cuentas[id] || null,
    transacciones: () => memorizar('txs', () => Object.values(store.datos.transacciones)
        .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || (b.creadoEn || 0) - (a.creadoEn || 0) || String(b.id).localeCompare(String(a.id)))),
    transaccion: (id) => store.datos.transacciones[id] || null,
    porRevisar: () => store.datos.porRevisar || {},
    // `presupuesto` de cada categoría = su tope en el mes actual (topes.js: cambios con fecha de inicio).
    categorias: () => memorizar('cats', () => categoriasDelMes(Object.values(store.datos.categorias), store.datos.topes, mesKey()).sort((a, b) => (a.orden ?? 99) - (b.orden ?? 99) || a.nombre.localeCompare(b.nombre))),
    categoria: (id) => store.datos.categorias[id] || { id, nombre: id ? id.charAt(0).toUpperCase() + id.slice(1) : 'Sin categoría', icono: 'tag', orden: 99 },
    // Índice fijo de color por categoría (sigue a la categoría, no a su ranking).
    indiceCategoria: (id) => memorizar('idxcat', () => Object.fromEntries(sel.categorias().map((c, i) => [c.id, i])))[id] ?? 99,
    saldos: () => memorizar('saldos', () => calcularSaldos(Object.values(store.datos.cuentas), Object.values(store.datos.transacciones))),
    saldo: (id) => sel.saldos()[id] || 0,
    patrimonio: () => memorizar('patrimonio', () => patrimonio(Object.values(store.datos.cuentas), sel.saldos(), porCobrar(sel.transacciones(), Object.values(store.datos.cuentas)), msiPorVenir(Object.values(store.datos.cuentas), sel.transacciones()))),
    // Avance de cada meta con lo apartado y la cuenta ligada (domain/apartados.js). La meta que
    // la app creaba sola para la antigua alcancía no se muestra si nunca le abonaste nada.
    metas: () => memorizar('metas', () => metasConCuentas(Object.values(store.datos.metas), Object.values(store.datos.cuentas), sel.saldos())
        .filter(m => !((m.auto || (m.cuentaId && m.nombre === 'Alcancía de morralla')) && !(m.abonado > 0) && !(m.deApartado > 0)))
        .sort((a, b) => (a.fechaLimite || '9999').localeCompare(b.fechaLimite || '9999'))),
    plantillas: () => memorizar('plantillas', () => Object.values(store.datos.plantillas).sort((a, b) => (a.creadoEn || 0) - (b.creadoEn || 0))),
    retos: () => memorizar('retos', () => Object.values(store.datos.retos).sort((a, b) => (b.inicio || '').localeCompare(a.inicio || ''))),
    recurrentes: () => memorizar('recs', () => Object.values(store.datos.recurrentes).sort((a, b) => (a.proximaFecha || '').localeCompare(b.proximaFecha || ''))),
    avisos: () => memorizar('avisos', () => construirAvisos({
        cuentas: sel.cuentas(), transacciones: sel.transacciones(), categorias: sel.categorias(),
        metas: sel.metas(), saldos: sel.saldos(), recurrentes: sel.recurrentes(), descartadas: store.datos.notifDescartadas, ignoradas: store.datos.ajustes?.suscripcionesNo,
    })),
    perfil: () => store.datos.perfil || {},
    ajustes: () => store.datos.ajustes || {},
};
