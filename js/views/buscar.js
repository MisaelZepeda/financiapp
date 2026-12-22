// Buscador global: movimientos, cuentas, categorías, metas, pagos fijos, personas y secciones.

import { sel } from '../core/store.js';
import { on } from '../core/eventos.js';
import { icon } from '../lib/icons.js';
import { money, escapeHtml, fechaCorta } from '../lib/format.js';
import { vacioTlacoHTML, cuentaFilaHTML, txFilaHTML, icoCat } from '../components/piezas.js';
import { FRECUENCIAS } from '../domain/recurrentes.js';
import { buscarTodo } from '../domain/buscar.js';
import { deudas } from './te-deben.js';

const MAX = 10;
const SECCIONES = [
    ['#/inicio', 'home', 'Inicio', 'resumen patrimonio total personalizar bloques'],
    ['#/movimientos', 'list', 'Movimientos', 'gastos ingresos transferencias historial'],
    ['#/cuentas', 'landmark', 'Cuentas', 'tarjetas bancos debito credito efectivo saldo'],
    ['#/comprar', 'credit-card', '¿Con cuál pago?', 'comparar tarjetas meses sin intereses msi simulador compra'],
    ['#/analisis', 'bar-chart', 'Análisis', 'graficas comparativo mapa de calor etiquetas resumen'],
    ['#/te-deben', 'share', 'Te deben', 'prestamos abonos cobrar amigos'],
    ['#/planear/presupuestos', 'target', 'Presupuestos', 'topes limites categorias'],
    ['#/planear/calendario', 'calendar', 'Calendario de pagos', 'vencimientos cortes fechas'],
    ['#/planear/metas', 'shield', 'Metas de ahorro', 'ahorrar apartado objetivo'],
    ['#/planear/recurrentes', 'repeat', 'Pagos fijos', 'suscripciones recurrentes renta nomina'],
    ['#/planear/retos', 'check-circle', 'Retos de Tlaco', 'habitos'],
    ['#/ajustes', 'settings', 'Ajustes', 'apariencia tema color estilo categorias favoritos avisos notificaciones siri atajos api respaldo exportar perfil'],
].map(([ruta, icono, titulo, claves]) => ({ ruta, icono, titulo, claves }));

let q = '', enfocar = false;

export const titulo = () => ({ titulo: 'Buscar', atras: '#/inicio' });
export function alEntrar() { enfocar = true; }

export function render() {
    return `<div class="search"><span>${icon('search')}</span><input id="bq" type="search" autocomplete="off" enterkeyhint="search" placeholder="Netflix, 250, #vacaciones, tarjeta…" value="${escapeHtml(q)}" data-input="buscarTodo" aria-label="Buscar en Morralla"></div>
        <div id="bq-res" aria-live="polite">${resultadosHTML()}</div>`;
}

export function montar() {
    if (!enfocar) return;
    enfocar = false;
    const el = document.getElementById('bq');
    el?.focus({ preventScroll: true }); el?.select();
}

const enlace = (href, ico, tit, sub = '') => `<a class="fila fila-link" href="${href}"><div class="fila-ico">${icon(ico)}</div>
    <div class="fila-body"><div class="fila-titulo">${escapeHtml(tit)}</div>${sub ? `<div class="fila-sub">${sub}</div>` : ''}</div>${icon('chevron-right', 'chev')}</a>`;
const grupo = (nombre, filas, pie = '') => filas.length ? `<p class="lista-label bq-label">${nombre}</p><section class="card card-flush"><div class="lista">${filas.join('')}</div>${pie}</section>` : '';

function resultadosHTML() {
    const r = buscarTodo(q, {
        secciones: SECCIONES, cuentas: sel.cuentas(), categorias: sel.categorias(), metas: sel.metas(),
        recurrentes: sel.recurrentes(), personas: deudas(), transacciones: sel.transacciones(),
    });
    if (!r) return `<p class="hint bq-ayuda">Escribe al menos 2 letras. Busca por nombre, monto, etiqueta, cuenta o sección.</p>`;
    const movs = r.movimientos;
    const html = [
        grupo('Secciones', r.secciones.slice(0, 4).map(s => enlace(s.ruta, s.icono, s.titulo))),
        grupo('Cuentas', r.cuentas.slice(0, 5).map(c => cuentaFilaHTML(c))),
        grupo('Pagos fijos', r.recurrentes.slice(0, 5).map(p => `<button type="button" class="fila fila-link bq-boton" data-action="editarRecurrente" data-id="${escapeHtml(p.id)}"><div class="fila-ico">${icon('repeat')}</div>
            <div class="fila-body"><div class="fila-titulo">${escapeHtml(p.desc)}</div><div class="fila-sub">${FRECUENCIAS[p.frecuencia] || ''}${p.activo === false ? ' · en pausa' : ''}</div></div><div class="fila-der"><span class="num privado">${money(p.monto)}</span></div></button>`)),
        grupo('Te deben', r.personas.slice(0, 5).map(p => enlace('#/te-deben', 'share', p.nombre))),
        grupo('Metas', r.metas.slice(0, 5).map(m => enlace('#/planear/metas', m.icono || 'target', m.nombre, `<span class="privado">${money(m.montoActual)}</span> de <span class="privado">${money(m.montoObjetivo)}</span>`))),
        grupo('Categorías', r.categorias.slice(0, 5).map(c => `<a class="fila fila-link" href="#/movimientos?categoria=${encodeURIComponent(c.id)}"><div ${icoCat(c.id)}>${icon(c.icono || 'tag')}</div><div class="fila-body"><div class="fila-titulo">${escapeHtml(c.nombre)}</div><div class="fila-sub">Ver sus gastos</div></div>${icon('chevron-right', 'chev')}</a>`)),
        grupo(`Movimientos (${movs.length})`, movs.slice(0, MAX).map(t => `<div class="bq-mov"><span class="bq-fecha">${fechaCorta(t.fecha)} ${t.fecha.slice(0, 4)}</span>${txFilaHTML(t)}</div>`),
            movs.length > MAX ? `<div class="bq-pie"><a class="btn btn-soft btn-block" href="#/movimientos?q=${encodeURIComponent(q.trim())}">Ver los ${movs.length} en Movimientos</a></div>` : ''),
    ].join('');
    return html || `<section class="card bq-vacio">${vacioTlacoHTML('sorprendido', 'No encontré nada', `Busqué "${q.trim()}" en toda la app. Prueba con menos letras o con el monto.`)}</section>`;
}

on('buscarTodo', (el) => { q = el.value; document.getElementById('bq-res').innerHTML = resultadosHTML(); }, 'input');
