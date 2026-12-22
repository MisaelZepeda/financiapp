// Piezas de HTML reutilizadas por varias vistas.

import { icon } from '../lib/icons.js';
import { money, moneyPartes, escapeHtml, TIPO_CUENTA, etiquetaDia } from '../lib/format.js';
import { institucionDe, colorDeCuenta, logoDeInstitucion } from '../domain/instituciones.js';
import { sel } from '../core/store.js';
import { accionesSwipeHTML } from './gestos.js';
import { tlacoSVG } from './tlaco.js';

export function vacioHTML(ico, texto, extra = '') {
    return `<div class="vacio">${icon(ico)}<div>${escapeHtml(texto)}</div>${extra}</div>`;
}

// Pantalla completa sin datos: Tlaco explica para qué sirve y ofrece cómo empezar.
// Para huecos chicos dentro de una tarjeta se usa vacioHTML.
export function vacioTlacoHTML(estado, titulo, texto, extra = '') {
    return `<div class="vacio vacio-tlaco">${tlacoSVG(estado, { tamano: 104 })}<h2>${escapeHtml(titulo)}</h2><p>${escapeHtml(texto)}</p>${extra}</div>`;
}

// Ícono de una cuenta: tu logo (enlace), el de su institución o su inicial con su color.
// Si el logo no carga (o el servicio devuelve el ícono genérico de 16 px), queda la inicial.
export function logoImgHTML(src, inicial) {
    return `<img src="${escapeHtml(src)}" alt="" data-fallback="${inicial}" loading="lazy" referrerpolicy="no-referrer"
        onload="if (this.naturalWidth && this.naturalWidth < 32) this.onerror()" onerror="this.onerror=null; this.onload=null; this.replaceWith(document.createTextNode(this.dataset.fallback));">`;
}
export function monogramaHTML(cuenta) {
    const color = colorDeCuenta(cuenta);
    const inst = institucionDe(cuenta);
    const inicial = escapeHtml((inst?.nombre || cuenta.banco || cuenta.nombre || '?').charAt(0).toUpperCase());
    const logo = cuenta.icono || logoDeInstitucion(inst);
    const contenido = logo ? logoImgHTML(logo, inicial) : inicial;
    return `<div class="fila-ico" style="background:color-mix(in srgb, ${color} 18%, transparent); color:color-mix(in srgb, ${color} 60%, var(--text));">${contenido}</div>`;
}

// Fila de cuenta (toca → detalle).
// Tarjeta visual de una cuenta: color del banco, nombre, saldo y últimos 4 dígitos.
// Con `enlace`, toda la tarjeta lleva al detalle de la cuenta.
const CHIP = '<svg class="tv-chip" viewBox="0 0 34 26" aria-hidden="true"><rect x="0.5" y="0.5" width="33" height="25" rx="5" fill="#e9c46a" stroke="#b8923a"/><path d="M0.5 9h10v8h-10M33.5 9h-10v8h10M10.5 0.5v25M23.5 0.5v25M10.5 13h13" stroke="#b8923a" fill="none"/></svg>';
export function tarjetaVisualHTML(c, { enlace = false } = {}) {
    const saldo = sel.saldo(c.id);
    const color = colorDeCuenta(c);
    const cred = c.tipo === 'credito';
    const p = moneyPartes(saldo);
    const etiqueta = cred ? 'Deuda' : c.tipo === 'efectivo' ? 'En la cartera' : 'Saldo';
    const inst = institucionDe(c);
    const banco = escapeHtml(c.banco && c.banco.toLowerCase() !== 'efectivo' ? c.banco : (inst?.nombre || (c.tipo === 'efectivo' ? 'Efectivo' : c.nombre)));
    const inner = `
        <div class="tv-top"><span class="tv-banco">${banco}</span><span class="tv-tipo">${TIPO_CUENTA[c.tipo] || ''}</span></div>
        ${c.tipo === 'efectivo' ? `<span class="tv-chip tv-billete">${icon('coin')}</span>` : CHIP}
        <div class="tv-saldo"><small>${etiqueta}</small><b class="num privado">${p.signo}${p.entero}<span class="cent">${p.decimales}</span></b></div>
        <div class="tv-pie"><span class="tv-nombre">${escapeHtml(c.nombre)}</span>${c.digitos ? `<span class="tv-digitos num">•••• ${escapeHtml(c.digitos)}</span>` : ''}</div>`;
    const estilo = `--tv:${color}`;
    return enlace
        ? `<a class="tarjeta-visual tv-${c.tipo}" href="#/cuenta/${encodeURIComponent(c.id)}" style="${estilo}" aria-label="${escapeHtml(c.nombre)}">${inner}</a>`
        : `<div class="tarjeta-visual tv-${c.tipo}" style="${estilo}">${inner}</div>`;
}

export function cuentaFilaHTML(c, { secundario } = {}) {
    const saldo = sel.saldo(c.id);
    // Banco y últimos dígitos (el tipo ya lo dice el grupo donde aparece la fila).
    const banco = c.banco && c.banco.toLowerCase() !== c.nombre.toLowerCase() ? escapeHtml(c.banco) : '';
    const sub = [banco, c.digitos ? `•• ${escapeHtml(c.digitos)}` : ''].filter(Boolean).join(' · ') || TIPO_CUENTA[c.tipo];
    const der = secundario ?? (c.tipo === 'credito' && c.limite > 0 ? `<small class="privado">Disp. ${money(c.limite - saldo)}</small>` : '');
    return `<a class="fila fila-link" href="#/cuenta/${encodeURIComponent(c.id)}">
        ${monogramaHTML(c)}
        <div class="fila-body"><div class="fila-titulo">${escapeHtml(c.nombre)}</div><div class="fila-sub">${sub}</div></div>
        <div class="fila-der"><span class="num privado">${money(saldo)}</span>${der}</div>
    </a>`;
}

const SUBTIPO = { pago_tdc: 'Pago de tarjeta', traspaso: 'Traspaso', alcancia: 'Monedas a la alcancía', rendimiento: 'Rendimiento', cashback: 'Cashback' };

// Ícono, color y textos de un movimiento.
export function describirTx(tx) {
    const origen = sel.cuenta(tx.cuentaId);
    const destino = sel.cuenta(tx.cuentaDestinoId);
    if (tx.tipo === 'transferencia') {
        return {
            icono: tx.subtipo === 'pago_tdc' ? 'credit-card' : tx.subtipo === 'alcancia' ? 'coin' : 'repeat', tono: tx.subtipo === 'alcancia' ? 'tono-accent' : '',
            titulo: tx.desc || SUBTIPO[tx.subtipo] || 'Transferencia',
            sub: `${origen?.nombre || 'Cuenta'} → ${destino?.nombre || 'Cuenta'}`,
            signo: '', clase: '',
        };
    }
    if (tx.tipo === 'ingreso') {
        return {
            icono: tx.subtipo === 'cashback' ? 'gift' : (tx.subtipo === 'rendimiento' ? 'trending-up' : 'coin'), tono: 'tono-pos',
            titulo: tx.desc || SUBTIPO[tx.subtipo] || 'Ingreso',
            sub: [tx.abonoDe ? `Abono de ${tx.abonoDe}` : SUBTIPO[tx.subtipo], origen?.nombre].filter(Boolean).join(' · ') || 'Ingreso',
            signo: '+', clase: 'pos',
        };
    }
    const cat = sel.categoria(tx.categoriaId);
    const dividido = Array.isArray(tx.partes) && tx.partes.length > 1;
    return {
        icono: tx.paraTercero ? 'share' : dividido ? 'list' : (cat.icono || 'tag'), tono: tx.paraTercero || dividido ? '' : 'ico-cat',
        estilo: tx.paraTercero || dividido ? '' : `style="--cat:${colorCategoria(tx.categoriaId)}"`,
        titulo: tx.desc || cat.nombre,
        sub: [tx.paraTercero ? `Para ${tx.paraTercero}` : dividido ? tx.partes.map(p => sel.categoria(p.categoriaId).nombre).join(' + ') : cat.nombre, origen?.nombre, tx.msi > 1 ? `${tx.msi} MSI` : ''].filter(Boolean).join(' · '),
        signo: '−', clase: '',
    };
}

// Una compra a meses sin intereses muestra su mensualidad y, abajo, el total.
function montoFilaHTML(tx, d) {
    const meses = tx.tipo === 'gasto' ? Number(tx.msi) || 0 : 0;
    if (meses <= 1) return `<span class="num privado ${d.clase}">${d.signo}${money(Math.abs(tx.monto))}</span>`;
    const mensualidad = Math.round(Math.abs(tx.monto) / meses * 100) / 100;
    return `<span class="num privado ${d.clase}">${d.signo}${money(mensualidad)}<span class="fila-mes">/mes</span></span><small class="privado">de ${money(Math.abs(tx.monto))}</small>`;
}

// Color de una categoría: el que eligió el usuario o uno de la serie por su orden.
export function colorCategoria(id) {
    const c = sel.categoria(id);
    return /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : `var(--series-${(sel.indiceCategoria(id) % 8) + 1})`;
}
// Atributos para el ícono de una categoría con su color.
export const icoCat = (id) => `class="fila-ico ico-cat" style="--cat:${colorCategoria(id)}"`;

export function txFilaHTML(tx) {
    const d = describirTx(tx);
    return `<div class="swipe">${accionesSwipeHTML(escapeHtml(tx.id))}<div class="fila fila-link swipe-fila" data-action="verTx" data-id="${escapeHtml(tx.id)}" role="button" tabindex="0">
        <div class="fila-ico ${d.tono}" ${d.estilo || ''}>${icon(d.icono)}</div>
        <div class="fila-body"><div class="fila-titulo">${escapeHtml(d.titulo)}</div><div class="fila-sub">${escapeHtml(d.sub)}${tx.etiquetas?.length ? ` ${tx.etiquetas.map(e => `<span class="tag">#${escapeHtml(e)}</span>`).join(' ')}` : ''}</div></div>
        <div class="fila-der">${montoFilaHTML(tx, d)}</div>
    </div></div>`;
}

// Lista de movimientos agrupada por día, con el neto del día.
export function txAgrupadasHTML(txs) {
    let html = '', dia = null, grupo = [];
    const cerrar = () => {
        if (!grupo.length) return;
        const neto = grupo.reduce((a, t) => a + (t.tipo === 'ingreso' ? t.monto : t.tipo === 'gasto' ? -t.monto / (Number(t.msi) > 1 ? Number(t.msi) : 1) : 0), 0);
        html += `<div class="grupo-fecha"><span>${etiquetaDia(dia)}</span><span class="num privado">${neto ? (neto > 0 ? '+' : '') + money(neto) : ''}</span></div>`;
        html += grupo.map(txFilaHTML).join('');
    };
    txs.forEach(t => { if (t.fecha !== dia) { cerrar(); dia = t.fecha; grupo = []; } grupo.push(t); });
    cerrar();
    return html;
}

export function avatarHTML(perfil) {
    const inicial = escapeHtml((perfil.nombre || 'U').trim().charAt(0).toUpperCase());
    return perfil.foto
        ? `<span class="avatar"><img src="${escapeHtml(perfil.foto)}" alt=""></span>`
        : `<span class="avatar">${inicial}</span>`;
}
