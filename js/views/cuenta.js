// Detalle de una cuenta: saldo, datos de la tarjeta, acciones rápidas y sus movimientos.

import { sel } from '../core/store.js';
import { icon } from '../lib/icons.js';
import { money, escapeHtml, TIPO_CUENTA, fechaLarga, cuandoRelativo } from '../lib/format.js';
import { txAgrupadasHTML, vacioHTML, tarjetaVisualHTML } from '../components/piezas.js';
import { estadoPago, porFacturar, montoEstadoConSigno, ultimoCorte } from '../domain/tarjetas.js';
import { msiDeCuenta } from '../domain/msi.js';
import { tarjetaApartadoHTML } from '../components/apartados.js';

export const titulo = ({ id }) => {
    const c = sel.cuenta(id);
    return { titulo: c?.nombre || 'Cuenta', subtitulo: c ? [c.banco, TIPO_CUENTA[c.tipo]].filter(Boolean).join(' · ') : '', atras: '#/cuentas' };
};

export function render({ id }) {
    const c = sel.cuenta(id);
    if (!c) return `<section class="card">${vacioHTML('landmark', 'Esta cuenta ya no existe.', '<a class="btn btn-soft btn-sm" href="#/cuentas">Ver cuentas</a>')}</section>`;
    const saldo = sel.saldo(id);
    const cred = c.tipo === 'credito';
    const txs = sel.transacciones().filter(t => t.cuentaId === id || t.cuentaDestinoId === id);

    let credito = '';
    if (cred) {
        const usado = c.limite > 0 ? Math.min(100, Math.max(0, saldo / c.limite * 100)) : 0;
        const e = estadoPago(c, sel.transacciones());
        credito = `<div class="cred-uso">
            ${c.limite > 0 ? `<div class="barra"><i style="width:${usado}%; background:${usado > 80 ? 'var(--neg)' : usado > 50 ? 'var(--warn)' : 'var(--accent)'}"></i></div>
            <div class="cred-uso-meta"><span>${Math.round(usado)}% usado</span><span class="privado">Disponible ${money(c.limite - saldo)} de ${money(c.limite)}</span></div>` : ''}
        </div>
        ${e ? `<div class="cred-pago">
            <div><small>Pago para no generar intereses</small><b class="num privado">${money(e.pago)}</b></div>
            <div><small>Fecha límite</small><b>${fechaLarga(e.fechaPago)} <span class="muted" style="font-weight:500">(${e.dias < 0 ? 'vencida' : cuandoRelativo(e.fechaPago)})</span></b></div>
            <div><small>Ya pagaste (desde el corte)</small><b class="num privado">${money(e.abonado)}</b></div>
            <div><small>Estado</small>${e.pagada ? `<span class="badge badge-pos">${icon('check')}Pagada</span>${e.marcada ? ` <button class="link" data-action="desmarcarPagada" data-id="${escapeHtml(id)}">Deshacer</button>` : ''}` : `<span class="badge ${e.dias < 0 ? 'badge-neg' : e.dias <= 3 ? 'badge-warn' : ''}">Faltan <span class="privado">${money(e.pendiente)}</span></span> <button class="link" data-action="marcarPagada" data-id="${escapeHtml(id)}">Marcar pagada</button>`}</div>
            <div><small>Corte</small><b>${fechaLarga(e.corte)}</b></div>
            <div><small>Compras para el próximo corte</small><b class="num privado">${money(porFacturar(c, sel.transacciones()))}</b></div>
        </div>` : ''}
        ${c.diaCorte ? conciliarHTML(c) : ''}`;
    }

    const acciones = cred
        ? [['pagarTarjeta', 'credit-card', 'Pagar'], ['cashback', 'gift', 'Cashback'], ['gastoCuenta', 'minus', 'Gasto'], ['editarCuenta', 'edit', 'Editar']]
        : [['gastoCuenta', 'minus', 'Gasto'], ['ingresoCuenta', 'plus', 'Ingreso'], ['traspasar', 'repeat', 'Traspasar'], c.tipo === 'debito' ? ['rendimiento', 'trending-up', 'Rendimiento'] : null, ['editarCuenta', 'edit', 'Editar']].filter(Boolean);

    return `<section class="card cuenta-hero">
            <div class="cuenta-hero-visual">${tarjetaVisualHTML(c)}
                ${c.tipo === 'debito' ? `<button class="icon-btn tv-compartir" data-action="compartirCuenta" data-id="${escapeHtml(id)}" title="Compartir datos de depósito" aria-label="Compartir datos de depósito">${icon('share')}</button>` : ''}</div>
            ${c.clabe ? `<p class="cuenta-datos">CLABE ${escapeHtml(c.clabe)}</p>` : ''}
            ${credito}
            <div class="acciones-rapidas">${acciones.map(([a, i, t]) => `<button data-action="${a}" data-id="${escapeHtml(id)}"><span>${icon(i === 'minus' ? 'trending-down' : i)}</span>${t}</button>`).join('')}</div>
        </section>
        ${cred ? msiHTML(c) : `<div class="seccion">${tarjetaApartadoHTML(c)}</div>`}
        <section class="seccion">
            <div class="seccion-head"><h2>Movimientos</h2><span class="card-meta">${txs.length}</span></div>
            <div class="card card-flush">${txs.length ? txAgrupadasHTML(txs.slice(0, 60)) : vacioHTML('list', 'Sin movimientos en esta cuenta.', '<button class="btn btn-soft btn-sm" data-action="nuevo">Registrar uno</button>')}
            ${txs.length > 60 ? `<div style="padding:14px 18px;"><a class="btn btn-soft btn-block" href="#/movimientos?cuenta=${encodeURIComponent(id)}">Ver todos</a></div>` : ''}</div>
        </section>`;
}

// Acceso a conciliar y, si ya se hizo con el último estado, su resultado.
function conciliarHTML(c) {
    const corte = ultimoCorte(c), k = c.conciliado;
    const hecho = k?.corte === corte;
    const cambio = hecho && Math.abs(montoEstadoConSigno(c, sel.transacciones(), corte) - k.monto) >= 0.01;
    return `<a class="con-acceso" href="#/cuenta/${encodeURIComponent(c.id)}/conciliar">${icon(hecho && !cambio ? 'check-circle' : 'search')}
        <span><b>${hecho && !cambio ? 'Conciliado con tu banco' : 'Conciliar con el banco'}</b><small>${cambio ? 'El estado cambió desde que lo conciliaste' : hecho ? `Estado del ${fechaLarga(corte)}` : '¿No coincide con tu banco? Encuentra la diferencia'}</small></span>${icon('chevron-right')}</a>`;
}

// Compras a meses sin intereses de la tarjeta: avance, lo que falta y cuándo se libera.
function msiHTML(c) {
    const { activas, terminadas, mensualidadTotal, pendienteTotal } = msiDeCuenta(c, sel.transacciones());
    if (!activas.length && !terminadas.length) return '';
    const fila = (m) => `<div class="fila fila-link msi-fila" data-action="verTx" data-id="${escapeHtml(m.tx.id)}">
        <div class="fila-body">
            <div class="fila-titulo">${escapeHtml(m.tx.desc || 'Compra a meses')}</div>
            <div class="barra sm" style="margin:7px 0 5px;"><i style="width:${(m.facturadas / m.meses) * 100}%"></i></div>
            <div class="fila-sub">${m.activa ? `${m.facturadas} de ${m.meses} · se libera ${fechaLarga(m.ultimoPago)}` : `Terminada · ${m.meses} meses`}</div>
        </div>
        <div class="fila-der"><span class="num privado">${money(m.mensualidad)}</span><small>${m.activa ? `faltan <span class="privado">${money(m.pendiente)}</span>` : 'al mes'}</small></div>
    </div>`;
    return `<section class="seccion">
        <div class="seccion-head"><h2>Meses sin intereses</h2><span class="card-meta">${activas.length} activa${activas.length === 1 ? '' : 's'}</span></div>
        <div class="card">
            ${activas.length ? `<div class="msi-totales">
                <div><small>Pagas al mes</small><b class="num privado">${money(mensualidadTotal)}</b></div>
                <div><small>Te falta por pagar</small><b class="num privado">${money(pendienteTotal)}</b></div>
            </div>` : ''}
            <div class="lista">${activas.map(fila).join('')}${terminadas.slice(0, 3).map(fila).join('')}</div>
        </div>
    </section>`;
}
