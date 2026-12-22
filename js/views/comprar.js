// ¿Con cuál pago?: compara tus tarjetas por fecha de pago y simula cómo quedarían los
// próximos meses con la compra. No guarda nada.

import { sel, setUi } from '../core/store.js';
import { on } from '../core/eventos.js';
import { icon } from '../lib/icons.js';
import { money, escapeHtml, fechaCorta, fechaLarga, nombreMesAnio } from '../lib/format.js';
import { vacioHTML, monogramaHTML } from '../components/piezas.js';
import { abrirRegistro } from '../components/registro.js';
import { compararTarjetas, simularCompra } from '../domain/compra.js';
import { hoyISO } from '../domain/fechas.js';

const PLAZOS = [0, 3, 6, 9, 12, 18, 24];
const VISIBLES = 6;
let e = { texto: '', msi: 0, cuentaId: null };

export const titulo = () => ({ titulo: '¿Con cuál pago?', subtitulo: 'Compara tus tarjetas', atras: '#/mas' });
export function alEntrar() { e = { texto: '', msi: 0, cuentaId: null }; }

export function render() {
    if (!sel.cuentas().some(c => c.tipo === 'credito')) return `<section class="card">${vacioHTML('credit-card', 'Agrega una tarjeta de crédito para comparar.', '<a class="btn btn-soft btn-sm" href="#/cuentas">Ir a Cuentas</a>')}</section>`;
    return `<section class="card">
            <div class="field"><label for="cp-monto">¿De cuánto es la compra?</label>
                <input id="cp-monto" class="ap-monto num" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${escapeHtml(e.texto)}" data-input="cpMonto"></div>
            <div class="field"><span class="label">¿Cómo la pagarías?</span>
                <div class="chips">${PLAZOS.map(m => `<button type="button" class="chip chip-sm ${m === e.msi ? 'activo' : ''}" aria-pressed="${m === e.msi}" data-action="cpPlazo" data-v="${m}">${m ? `${m} meses` : 'De contado'}</button>`).join('')}</div>
                ${e.msi ? '<span class="hint">Meses sin intereses. Confirma que la tienda y tu banco los den.</span>' : ''}</div>
        </section>
        <div id="cp-res">${resultadoHTML()}</div>`;
}

function leerMonto() {
    const n = Math.round(Number(e.texto.replace(/[$,\s]/g, '')) * 100) / 100;
    return n > 0 ? n : 0;
}

function resultadoHTML() {
    const monto = leerMonto();
    const lista = compararTarjetas(sel.cuentas(), sel.saldos(), { monto });
    const elegida = lista.find(x => x.cuenta.id === e.cuentaId && x.fechaPago) || lista.find(x => x.fechaPago);
    // "Más plazo" solo si de verdad es la que da más días y la compra cabe en su límite.
    const maximo = Math.max(...lista.map(x => x.dias ?? -1));
    return `<section class="card cp-seccion">
            <div class="card-head"><h2 class="card-title">Si compras hoy</h2><span class="card-meta">${fechaCorta(hoyISO())}</span></div>
            <div class="cp-lista" role="radiogroup" aria-label="Tarjeta">${lista.map(x => tarjetaHTML(x, x === elegida, x.dias === maximo && x.alcanza)).join('')}</div>
        </section>
        ${elegida ? simuladorHTML(elegida, monto) : ''}`;
}

function tarjetaHTML(x, activa, mejor) {
    const id = escapeHtml(x.cuenta.id), nombre = escapeHtml(x.cuenta.nombre);
    if (!x.fechaPago) return `<div class="cp-op">${monogramaHTML(x.cuenta)}<span class="cp-txt"><b>${nombre}</b><small>Le faltan sus fechas de corte y pago</small></span><button class="link" data-action="editarCuenta" data-id="${id}">Agregar</button></div>`;
    return `<button type="button" class="cp-op ${activa ? 'activa' : ''}" role="radio" aria-checked="${activa}" data-action="cpTarjeta" data-id="${id}">${monogramaHTML(x.cuenta)}
        <span class="cp-txt"><b>${nombre}</b><small>${e.msi ? 'Primer pago' : 'La pagarías'} el ${fechaLarga(x.fechaPago)}</small>
            ${x.siPasa ? `<small class="cp-nota">Corta ${x.corte === hoyISO() ? 'hoy' : 'mañana'}: si el banco la registra después, sería el ${fechaCorta(x.siPasa)}</small>` : ''}
            ${x.alcanza ? '' : `<small class="cp-nota">Supera tu crédito disponible: <span class="privado">${money(Math.max(0, x.disponible))}</span></small>`}</span>
        <span class="cp-dias"><b class="num">${x.dias}</b><small>días</small>${mejor ? '<span class="badge badge-pos">Más plazo</span>' : ''}</span></button>`;
}

function simuladorHTML(x, monto) {
    const cabeza = `<div class="card-head"><h2 class="card-title">Cómo quedarían tus meses</h2><span class="card-meta">${escapeHtml(x.cuenta.nombre)}</span></div>`;
    if (!monto) return `<section class="card cp-seccion">${cabeza}<p class="hint">Escribe el monto para ver cuánto se sumaría a tus próximos pagos de tarjeta.</p></section>`;
    const s = simularCompra({ cuentas: sel.cuentas(), transacciones: sel.transacciones(), cuentaId: x.cuenta.id, monto, msi: e.msi });
    const tope = Math.max(1, ...s.meses.map(m => m.despues));
    const fila = (m) => `<div class="cp-mes"><div class="cp-mes-txt"><span>${nombreMesAnio(m.mes)}</span><b class="num privado">${money(m.despues)}</b></div>
        <div class="cp-barra" aria-hidden="true"><i style="width:${m.antes / tope * 100}%"></i><i class="nuevo" style="width:${m.nuevo / tope * 100}%"></i></div>
        ${m.nuevo > 0 ? `<small>Ya tienes <span class="privado">${money(m.antes)}</span> + <span class="privado">${money(m.nuevo)}</span> de esta compra</small>` : ''}</div>`;
    const resto = s.meses.slice(VISIBLES);
    return `<section class="card cp-seccion">${cabeza}
        <p class="cp-resumen">${e.msi ? `<b class="privado">${money(s.mensualidad)}</b> al mes durante ${e.msi} meses. Terminas de pagar el ${fechaLarga(s.ultimoPago)}.` : `<b class="privado">${money(monto)}</b> en un solo pago, el ${fechaLarga(s.primerPago)}.`}</p>
        <div class="cp-leyenda"><span><i></i>Lo que ya debes pagar</span><span><i class="nuevo"></i>Esta compra</span></div>
        ${s.meses.slice(0, VISIBLES).map(fila).join('')}
        ${resto.length ? `<details class="cp-resto"><summary>Ver ${resto.length} ${resto.length === 1 ? 'mes' : 'meses'} más</summary>${resto.map(fila).join('')}</details>` : ''}
        <p class="hint">Suma todas tus tarjetas con lo registrado hasta hoy. No incluye pagos fijos por venir ni compras que aún no haces.</p>
        <button class="btn btn-soft btn-block" data-action="cpRegistrar" data-id="${escapeHtml(x.cuenta.id)}">${icon('plus')}Ya la compré, registrarla</button>
    </section>`;
}

on('cpMonto', (el) => { e.texto = el.value; document.getElementById('cp-res').innerHTML = resultadoHTML(); }, 'input');
on('cpPlazo', (el) => { e.msi = Number(el.dataset.v); setUi({}); });
on('cpTarjeta', (el) => {
    e.cuentaId = el.dataset.id; setUi({});
    document.querySelector(`[data-action="cpTarjeta"][data-id="${CSS.escape(e.cuentaId)}"]`)?.focus({ preventScroll: true });
});
on('cpRegistrar', (el) => abrirRegistro({ tipo: 'gasto', monto: leerMonto(), cuentaId: el.dataset.id, msi: e.msi, masOpciones: e.msi > 1 }));
