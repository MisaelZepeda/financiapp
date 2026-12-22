// Planear: Presupuestos, Calendario, Metas, Recurrentes y Retos en una sola sección con pestañas.

import { store, sel } from '../core/store.js';
import { on } from '../core/eventos.js';
import * as A from '../core/actions.js';
import { icon } from '../lib/icons.js';
import { money, escapeHtml, fechaLarga, cuandoRelativo, nombreMesAnio } from '../lib/format.js';
import { vacioTlacoHTML, colorCategoria, icoCat } from '../components/piezas.js';
import { calendarioHTML } from './calendario.js';
import { retosHTML, celebrarRetos } from './retos.js';
import { abrirHoja, cerrarHoja, toast } from '../components/capas.js';
import { abrirFormCategoria, abrirFormRecurrente } from '../components/formularios.js';
import { resumenMes } from '../domain/analisis.js';
import { pendientes, FRECUENCIAS } from '../domain/recurrentes.js';
import { detectarSuscripciones, subidasDePrecio } from '../domain/suscripciones.js';
import { clavePrecio } from '../domain/notificaciones.js';
import { mesKey, hoyISO, ultimoDiaMes, diasEntre, aFecha } from '../domain/fechas.js';

const TABS = { presupuestos: 'Presupuestos', calendario: 'Calendario', metas: 'Metas', recurrentes: 'Pagos fijos', retos: 'Retos' };
const TITULOS = { presupuestos: 'Presupuestos', calendario: 'Calendario de pagos', metas: 'Metas de ahorro', recurrentes: 'Pagos fijos', retos: 'Retos de Tlaco' };

export const titulo = ({ tab } = {}) => ({ titulo: TITULOS[tab] || TITULOS.presupuestos, atras: '#/mas' });

// ---------- Presupuestos ----------
function presupuestosHTML() {
    const key = mesKey();
    const { porCategoria } = resumenMes(sel.transacciones(), key);
    const cats = sel.categorias();
    const con = cats.filter(c => Number(c.presupuesto) > 0);
    const sin = cats.filter(c => !(Number(c.presupuesto) > 0));
    const asignado = con.reduce((a, c) => a + Number(c.presupuesto), 0);
    const gastado = con.reduce((a, c) => a + (porCategoria[c.id] || 0), 0);
    const diasRestantes = diasEntre(hoyISO(), ultimoDiaMes(key)) + 1;
    const disponible = Math.max(0, asignado - gastado);
    const pctTotal = asignado ? gastado / asignado * 100 : 0;
    const color = (p) => p > 100 ? 'var(--neg)' : p > 85 ? 'var(--warn)' : 'var(--accent)';

    const resumen = con.length ? `<section class="card">
        <p class="card-meta">${nombreMesAnio(key)}</p>
        <p class="pres-total"><span class="num privado">${money(gastado)}</span> <span class="muted num privado">de ${money(asignado)}</span></p>
        <div class="barra"><i style="width:${Math.min(100, pctTotal)}%; background:${color(pctTotal)}"></i></div>
        <p class="hint" style="margin-top:10px;">${gastado > asignado ? `Te pasaste por <b class="neg privado">${money(gastado - asignado)}</b>.` : `Te quedan <b class="privado">${money(disponible)}</b>: unos <b class="privado">${money(disponible / diasRestantes)}</b> por día durante ${diasRestantes} día${diasRestantes === 1 ? '' : 's'}.`}</p>
    </section>` : '';

    const filas = con.map(c => {
        const g = porCategoria[c.id] || 0, p = g / c.presupuesto * 100;
        return `<a class="fila fila-link" href="#/movimientos?categoria=${encodeURIComponent(c.id)}&mes=${key}">
            <div ${icoCat(c.id)}>${icon(c.icono || 'tag')}</div>
            <div class="fila-body">
                <div class="comp-top"><span class="fila-titulo">${escapeHtml(c.nombre)}</span><span class="num ${p > 100 ? 'neg' : ''}" style="font-weight:600; font-size:13px;">${Math.round(p)}%</span></div>
                <div class="barra sm" style="margin:6px 0 4px;"><i style="width:${Math.min(100, p)}%; background:${p > 85 ? color(p) : colorCategoria(c.id)}"></i></div>
                <div class="fila-sub"><span class="privado">${money(g)}</span> de <span class="privado">${money(c.presupuesto)}</span> · ${g > c.presupuesto ? `<span class="neg">excedido</span>` : `quedan <span class="privado">${money(c.presupuesto - g)}</span>`}</div>
            </div>
        </a>`;
    }).join('');

    return `${resumen}
        <section class="card" style="margin-top:14px;">
            <div class="card-head"><h2 class="card-title">Por categoría</h2><button class="link" data-action="editarPresupuestos">Ajustar límites</button></div>
            ${con.length ? `<div class="lista">${filas}</div>` : vacioTlacoHTML('tranquilo', 'Ponle un límite a tus gastos', 'Elige un tope al mes para las categorías que quieras y te aviso cuando te acerques.', '<button class="btn btn-primary" data-action="editarPresupuestos">Definir presupuestos</button>')}
            ${sin.length && con.length ? `<p class="lista-label" style="margin-top:14px;">Sin presupuesto</p><div class="chips">${sin.map(c => `<button class="chip chip-sm" data-action="editarCategoria" data-id="${escapeHtml(c.id)}">${icon(c.icono || 'tag')}${escapeHtml(c.nombre)}</button>`).join('')}</div>` : ''}
        </section>`;
}

function abrirLimites() {
    abrirHoja({
        titulo: 'Presupuestos mensuales',
        html: `<form data-submit="guardarPresupuestos">
            <p class="hint" style="margin-bottom:14px;">Deja en blanco las categorías sin límite. Con ${icon('edit')} cambias el nombre y el ícono.</p>
            ${sel.categorias().map(c => `<div class="field-inline"><label for="pr-${escapeHtml(c.id)}"><span class="cat-punto" style="--cat:${colorCategoria(c.id)}">${icon(c.icono || 'tag')}</span>${escapeHtml(c.nombre)}</label>
                <button type="button" class="icon-btn" data-action="presDiseno" data-id="${escapeHtml(c.id)}" aria-label="Editar ${escapeHtml(c.nombre)}">${icon('edit')}</button>
                <input id="pr-${escapeHtml(c.id)}" name="${escapeHtml(c.id)}" inputmode="decimal" placeholder="Sin límite" value="${c.presupuesto || ''}"></div>`).join('')}
            <div class="hoja-foot"><button type="button" class="btn btn-soft" data-action="presNueva">${icon('plus')}Categoría</button><button type="submit" class="btn btn-primary">Guardar</button></div>
        </form>`,
    });
}
const limitesDe = (form) => {
    const mapa = {};
    [...form.elements].forEach(el => { if (el.name) mapa[el.name] = parseFloat(el.value) || 0; });
    return mapa;
};
on('editarPresupuestos', abrirLimites);
on('guardarPresupuestos', async (form) => {
    await A.guardarPresupuestos(limitesDe(form));
    cerrarHoja(); toast('Presupuestos guardados');
}, 'submit');
// Editar el diseño de una categoría (o crear una) sin perder los límites
// que ya escribiste: se guardan primero y al terminar vuelves a esta lista.
async function aCategoria(id) {
    const form = document.querySelector('form[data-submit="guardarPresupuestos"]');
    if (form) await A.guardarPresupuestos(limitesDe(form));
    abrirFormCategoria(id, { alTerminar: abrirLimites });
}
on('presDiseno', (el) => aCategoria(el.dataset.id));
on('presNueva', () => aCategoria(null));

// ---------- Metas ----------
// De dónde sale el avance que no son abonos a mano.
function origenMeta(m) {
    const partes = [];
    if (m.deApartado > 0) partes.push(`<span class="privado">${money(m.deApartado)}</span> apartados`);
    if (m.deCuenta) partes.push(`<span class="privado">${money(m.deCuenta)}</span> de ${escapeHtml(sel.cuenta(m.cuentaId)?.nombre || 'tu cuenta')}`);
    return partes.length ? `Incluye ${partes.join(' y ')}` : '';
}

function metasHTML() {
    const metas = sel.metas();
    const tarjetas = metas.map(m => {
        const p = m.montoObjetivo > 0 ? Math.min(100, m.montoActual / m.montoObjetivo * 100) : 0;
        const falta = Math.max(0, m.montoObjetivo - m.montoActual);
        let ritmo = '';
        if (m.fechaLimite && falta > 0) {
            const hoy = new Date(), fin = aFecha(m.fechaLimite);
            const mesesRest = Math.max(1, (fin.getFullYear() - hoy.getFullYear()) * 12 + (fin.getMonth() - hoy.getMonth()));
            ritmo = `<span class="privado">${money(falta / mesesRest)}</span> al mes para llegar a tiempo`;
        }
        return `<section class="card meta">
            <div class="meta-top"><div class="fila-ico tono-accent">${icon(m.icono || 'target')}</div>
                <div class="fila-body"><div class="fila-titulo">${escapeHtml(m.nombre)}</div><div class="fila-sub">${origenMeta(m) || (m.fechaLimite ? `Para el ${fechaLarga(m.fechaLimite)}` : 'Sin fecha límite')}</div></div>
                <button class="icon-btn" data-action="editarMeta" data-id="${escapeHtml(m.id)}" aria-label="Editar meta">${icon('edit')}</button></div>
            <p class="meta-monto"><span class="num privado">${money(m.montoActual)}</span> <span class="muted num privado">/ ${money(m.montoObjetivo)}</span></p>
            <div class="barra"><i style="width:${p}%; ${p >= 100 ? 'background:var(--pos)' : ''}"></i></div>
            <div class="meta-pie"><span>${Math.round(p)}%</span><span>${p >= 100 ? '<span class="pos">¡Meta lograda!</span>' : ritmo || `Faltan <span class="privado">${money(falta)}</span>`}</span></div>
            <div class="meta-btns"><button class="btn btn-primary btn-sm" data-action="abonarMeta" data-id="${escapeHtml(m.id)}">${icon('plus')}Abonar</button>${m.abonado > 0 ? `<button class="btn btn-soft btn-sm" data-action="retirarMeta" data-id="${escapeHtml(m.id)}">Retirar</button>` : ''}</div>
        </section>`;
    }).join('');
    if (!metas.length) return `<section class="card">${vacioTlacoHTML('contento', '¿Para qué quieres ahorrar?', 'Un viaje, un fondo de emergencia, una compra grande. Ponle nombre y monto, y aquí verás cuánto llevas.', `<button class="btn btn-primary" data-action="nuevaMeta">${icon('plus')}Nueva meta</button>`)}</section>`;
    return `<div class="acciones-top"><button class="btn btn-primary" data-action="nuevaMeta">${icon('plus')}Nueva meta</button></div>
        <div class="metas-grid">${tarjetas}</div>`;
}

// ---------- Recurrentes ----------
const detectadas = () => detectarSuscripciones(sel.transacciones(), sel.recurrentes(), sel.ajustes().suscripcionesNo);
const subidas = () => subidasDePrecio(sel.transacciones(), sel.recurrentes()).filter(s => !store.datos.notifDescartadas?.[clavePrecio(s)]);

// Lo que subió de precio y lo que se repite cada mes sin estar en la lista.
function sugerenciasHTML() {
    const caras = subidas(), nuevas = detectadas();
    const subio = caras.length ? `<section class="card sus-card"><h2 class="card-title">Subió de precio</h2>${caras.map(s => `<div class="sus-item">
        <div class="sus-txt"><b>${escapeHtml(s.desc)}</b><span>De <span class="privado">${money(s.antes)}</span> a <b class="privado">${money(s.ahora)}</b> al mes</span>
            <small>Son <span class="privado">${money((s.ahora - s.antes) * 12)}</span> más al año</small></div>
        <div class="sus-acc">${s.recurrenteId ? `<button class="btn btn-soft btn-sm" data-action="susPrecio" data-id="${escapeHtml(s.recurrenteId)}" data-monto="${s.ahora}">Actualizar pago fijo</button>` : ''}
            <button class="btn btn-ghost btn-sm" data-action="susVisto" data-key="${escapeHtml(clavePrecio(s))}">${s.recurrenteId ? 'Dejar igual' : 'Entendido'}</button></div></div>`).join('')}</section>` : '';
    const repetidos = nuevas.length ? `<section class="card sus-card"><h2 class="card-title">Se repiten cada mes</h2>
        <p class="hint">Los encontré en tus movimientos. Si los agregas, aparecen en tu calendario y te aviso cuando toquen.</p>
        ${nuevas.map(s => `<div class="sus-item"><div class="sus-txt"><b>${escapeHtml(s.desc)}</b><span><span class="privado">${money(s.monto)}</span> · cerca del día ${s.diaMes}</span>
            <small>${s.veces >= 6 ? "6 meses o más" : `${s.veces} meses seguidos`} · ${escapeHtml(sel.cuenta(s.cuentaId)?.nombre || 'Sin cuenta')}</small></div>
        <div class="sus-acc"><button class="btn btn-soft btn-sm" data-action="susAgregar" data-clave="${escapeHtml(s.clave)}">Agregar</button>
            <button class="btn btn-ghost btn-sm" data-action="susNo" data-clave="${escapeHtml(s.clave)}">No sugerir</button></div></div>`).join('')}</section>` : '';
    return subio + repetidos;
}

on('susAgregar', (el) => {
    const s = detectadas().find(x => x.clave === el.dataset.clave);
    if (s) abrirFormRecurrente(null, { ...s, tipo: 'gasto', frecuencia: 'mensual' });
});
on('susNo', async (el) => { await A.guardarAjustes({ [`suscripcionesNo/${el.dataset.clave}`]: true }); toast('Ya no te lo sugiero'); });
on('susPrecio', async (el) => { await A.guardarRecurrente({ id: el.dataset.id, monto: Number(el.dataset.monto) }); toast('Pago fijo actualizado'); });
on('susVisto', (el) => A.descartarAvisos([el.dataset.key]));

function recurrentesHTML() {
    const recs = sel.recurrentes();
    const pend = pendientes(recs);
    const fila = (r) => {
        const pausado = r.activo === false;
        const cat = r.tipo === 'gasto' ? sel.categoria(r.categoriaId) : null;
        const esPend = pend.includes(r);
        return `<div class="fila fila-fijo ${pausado ? 'pausado' : ''}">
            <div ${cat ? icoCat(r.categoriaId) : `class="fila-ico ${r.tipo === 'ingreso' ? 'tono-pos' : ''}"`}>${icon(cat?.icono || 'coin')}</div>
            <div class="fila-body fila-link" data-action="editarRecurrente" data-id="${escapeHtml(r.id)}">
                <div class="fila-titulo">${escapeHtml(r.desc)}${pausado ? ' <span class="badge">Pausado</span>' : ''}</div>
                <div class="fila-sub">${FRECUENCIAS[r.frecuencia] || ''} · ${escapeHtml(sel.cuenta(r.cuentaId)?.nombre || 'Sin cuenta')} · ${pausado ? 'en pausa' : esPend ? '<span class="accent-ink">pendiente</span>' : `próximo ${cuandoRelativo(r.proximaFecha)}`}</div>
            </div>
            <div class="fila-der"><span class="num privado ${r.tipo === 'ingreso' ? 'pos' : ''}">${r.tipo === 'ingreso' ? '+' : ''}${money(r.monto)}</span></div>
            ${esPend ? `<button class="btn btn-primary btn-sm" data-action="generarRecurrente" data-id="${escapeHtml(r.id)}">Registrar</button>` : pausado ? '' : `<button class="btn btn-soft btn-sm" data-action="generarRecurrente" data-id="${escapeHtml(r.id)}" title="Registrarlo hoy, antes de su fecha">Registrar ya</button>`}
            <button class="icon-btn" data-action="pausarRecurrente" data-id="${escapeHtml(r.id)}" title="${pausado ? 'Reanudar' : 'Pausar'}" aria-label="${pausado ? 'Reanudar' : 'Pausar'}">${icon(pausado ? 'play' : 'pause')}</button>
        </div>`;
    };
    const mensualGasto = recs.filter(r => r.activo !== false && r.tipo === 'gasto').reduce((a, r) => a + r.monto * (r.frecuencia === 'semanal' ? 4.33 : r.frecuencia === 'quincenal' ? 2 : 1), 0);
    if (!recs.length) return `<section class="card">${vacioTlacoHTML('tranquilo', 'Lo que se repite, una sola vez', 'Agrega tu renta, tus suscripciones o tu nómina, y te recuerdo cuando toque registrarlas.', `<button class="btn btn-primary" data-action="nuevoRecurrente">${icon('plus')}Nuevo pago fijo</button>`)}</section>${sugerenciasHTML()}`;
    return `${pend.length ? `<div class="banner">${icon('repeat')}<p><b>${pend.length}</b> pago${pend.length > 1 ? 's' : ''} fijo${pend.length > 1 ? 's' : ''} por registrar.</p><button class="btn btn-primary btn-sm" data-action="generarPendientes">Registrar todos</button></div>` : ''}
        <div class="acciones-top"><span class="hint">Gasto fijo aprox.: <b class="privado">${money(mensualGasto)}</b> al mes</span><button class="btn btn-primary" data-action="nuevoRecurrente">${icon('plus')}Nuevo</button></div>
        <section class="card card-flush"><div class="lista">${recs.map(fila).join('')}</div></section>
        ${sugerenciasHTML()}`;
}

export function render({ tab = 'presupuestos' }) {
    const t = TABS[tab] ? tab : 'presupuestos';
    return `<div class="seg tabs-planear">${Object.entries(TABS).map(([k, n]) => `<a class="${k === t ? 'activo' : ''}" href="#/planear/${k}">${n}</a>`).join('')}</div>
        <div id="planear-contenido" style="margin-top:14px;">${t === 'presupuestos' ? presupuestosHTML() : t === 'calendario' ? calendarioHTML() : t === 'metas' ? metasHTML() : t === 'retos' ? retosHTML() : recurrentesHTML()}</div>`;
}

export function montar(el, { tab } = {}) {
    // La pestaña activa queda a la vista en pantallas angostas (sin mover la página).
    const tabs = el.querySelector('.tabs-planear'), activa = tabs?.querySelector('.activo');
    if (tabs && activa) tabs.scrollLeft = activa.offsetLeft - (tabs.clientWidth - activa.offsetWidth) / 2;
    if (tab === 'retos') celebrarRetos();
}

on('pausarRecurrente', async (el) => {
    const r = sel.recurrentes().find(x => x.id === el.dataset.id);
    if (!r) return;
    await A.pausarRecurrente(r.id, r.activo === false);
    toast(r.activo === false ? 'Pago fijo reanudado' : 'Pago fijo en pausa');
});
