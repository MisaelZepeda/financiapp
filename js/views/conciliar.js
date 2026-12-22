// Conciliar una tarjeta: escribes lo que dice tu banco, y se ve la diferencia con
// Morralla y qué movimientos pueden explicarla.

import { sel, setUi } from '../core/store.js';
import { on } from '../core/eventos.js';
import { guardarConciliado } from '../core/actions.js';
import { icon } from '../lib/icons.js';
import { money, escapeHtml, fechaCorta, fechaLarga } from '../lib/format.js';
import { vacioHTML } from '../components/piezas.js';
import { toast } from '../components/capas.js';
import { abrirRegistro } from '../components/registro.js';
import { cortesRecientes, admitePendiente, lineasEstado, segunMorralla, posiblesCausas, sumaLineas } from '../domain/conciliar.js';

// Lo escrito se conserva mientras corriges movimientos (solo en memoria).
let e = null;   // { id, corte, conPagos, texto, favor, vistos: Set }

export const titulo = ({ id }) => ({ titulo: 'Conciliar', subtitulo: `${sel.cuenta(id)?.nombre || ''} con tu banco`, atras: `#/cuenta/${encodeURIComponent(id)}` });

export function render({ id }) {
    const c = sel.cuenta(id);
    if (!c || c.tipo !== 'credito' || !c.diaCorte) return `<section class="card">${vacioHTML('credit-card', 'Para conciliar, la tarjeta necesita su día de corte.', `<a class="btn btn-soft btn-sm" href="#/cuenta/${encodeURIComponent(id)}">Volver a la cuenta</a>`)}</section>`;
    const cortes = cortesRecientes(c);
    if (e?.id !== id || !cortes.includes(e.corte)) e = { id, corte: cortes[0], conPagos: false, texto: '', favor: false, vistos: new Set() };
    const puede = admitePendiente(c, sel.transacciones(), e.corte);
    if (!puede) e.conPagos = false;
    const seg = (accion, v, texto, activo) => `<button type="button" class="${activo ? 'activo' : ''}" aria-pressed="${activo}" data-action="${accion}" data-v="${v}">${texto}</button>`;
    return `<section class="card">
            <div class="field"><span class="label">Estado que cerró el</span>
                <div class="chips">${cortes.map(k => `<button type="button" class="chip ${k === e.corte ? 'activo' : ''}" aria-pressed="${k === e.corte}" data-action="conCorte" data-v="${k}">${fechaCorta(k)}</button>`).join('')}</div></div>
            ${puede ? `<div class="field"><span class="label">¿Qué dato vas a comparar?</span>
                <div class="seg">${seg('conModo', '', 'Total del estado', !e.conPagos)}${seg('conModo', '1', 'Lo que falta hoy', e.conPagos)}</div></div>` : ''}
            <div class="field"><label for="con-banco">${e.conPagos ? 'Tu banco dice que de ese estado hay' : 'Pago para no generar intereses, según tu banco'}</label>
                <div class="con-monto"><input id="con-banco" class="ap-monto num" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${escapeHtml(e.texto)}" data-input="conBanco">
                <div class="seg">${seg('conFavor', '', 'Por pagar', !e.favor)}${seg('conFavor', '1', 'A favor', e.favor)}</div></div></div>
            <div id="con-res" aria-live="polite">${resultadoHTML(c)}</div>
        </section>
        ${lineasHTML(c)}`;
}

function leerBanco() {
    const t = e.texto.replace(/[$,\s]/g, '');
    if (!/^\d*\.?\d+$|^\d+\.$/.test(t)) return null;
    const n = Math.round(Number(t) * 100) / 100;
    return e.favor ? -n : n;
}
const conSigno = (n) => (n < 0 ? `${money(-n)} a favor` : money(n));

function calcular(c) {
    const banco = leerBanco();
    const app = segunMorralla(c, sel.transacciones(), e.corte, e.conPagos);
    return { banco, app, dif: banco === null ? null : Math.round((app - banco) * 100) / 100 };
}

function resultadoHTML(c) {
    const { banco, app, dif } = calcular(c);
    const filas = `<div class="con-comp"><div><small>Morralla</small><b class="num privado">${conSigno(app)}</b></div><div><small>Tu banco</small><b class="num privado">${banco === null ? '—' : conSigno(banco)}</b></div></div>`;
    if (dif === null) return `${filas}<p class="hint">Escribe la cifra de tu banco para ver la diferencia.</p>`;
    if (Math.abs(dif) < 1) return `${filas}<div class="con-dif bien">${icon('check-circle')}<div><b>${dif === 0 ? 'Coincide con tu banco' : `Coincide, salvo ${money(Math.abs(dif))} de redondeo`}</b></div></div>
        <button class="btn btn-primary btn-block" data-action="conGuardar">${icon('check')}Marcar como conciliado</button>`;
    const causas = posiblesCausas({ cuenta: c, transacciones: sel.transacciones(), recurrentes: sel.recurrentes(), corte: e.corte, conPagos: e.conPagos, diferencia: dif });
    return `${filas}
        <div class="con-dif">${icon('alert-circle')}<div><b>Diferencia de <span class="privado">${money(Math.abs(dif))}</span></b><small>${dif > 0 ? 'Morralla cuenta más que tu banco: puede sobrar un cargo o faltar un reembolso.' : 'Tu banco cuenta más que Morralla: puede faltar un cargo.'}</small></div></div>
        ${causas.length ? `<h3 class="con-sub">Puede ser esto</h3>${causas.map(causaHTML).join('')}`
            : `<p class="hint">Ningún movimiento explica solo esa cantidad. Compara la lista de abajo con tu estado de cuenta y palomea los que sí aparezcan.</p>`}
        ${dif < 0 ? `<button class="btn btn-soft btn-block" data-action="conRegistrar">${icon('plus')}Registrar un cargo que falta</button>` : ''}`;
}

const TEXTO = {
    repetido: () => ['Puede estar repetido', 'Hay dos cargos iguales con pocos días de diferencia. Si solo compraste una vez, borra uno.'],
    sobra: () => ['Este cargo es por la misma cantidad', 'Revisa si aparece en tu estado de cuenta. Si no, puede ser de otra tarjeta o de otro corte.'],
    cercaCorte: () => ['Compra muy cerca del corte', 'El banco pudo pasarla al siguiente estado. Si es así, cambia su fecha al día en que el banco la registró.'],
    reembolsoDespues: () => ['Reembolso o cashback posterior al corte', 'El banco pudo aplicarlo en este estado. Si es así, cambia su fecha al día del corte o antes.'],
    pagoAntes: () => ['Pago hecho antes del corte', 'Morralla lo cuenta para el estado anterior. Si tu banco lo aplicó a este, cambia su fecha al día del corte.'],
    previoFavor: () => ['Pagaste de más el mes anterior', 'Tu banco descuenta ese saldo a favor en este estado y Morralla no lo arrastra. No hay ningún movimiento que corregir.'],
    eraMSI: (x) => [`¿Fue a ${x.meses} meses sin intereses?`, 'Está registrada completa. A ese plazo, la mensualidad explicaría la diferencia exacta.'],
    alReves: () => ['¿Era un reembolso?', 'Está registrado como gasto. Si fue dinero que te regresaron, cámbialo a ingreso.'],
    varios: (x) => [`Estos ${x.txs.length} cargos suman la diferencia`, 'Puede ser coincidencia. Revisa si aparecen en tu estado de cuenta.'],
    corteAnterior: () => ['Compra de días antes, en el estado anterior', 'El banco pudo cobrarla en este. Si es así, cambia su fecha al día en que el banco la registró.'],
    otraCuenta: (x) => ['Está registrada en otra cuenta', `Aparece en ${escapeHtml(sel.cuenta(x.txs[0].cuentaId)?.nombre || 'otra cuenta')}. Si la pagaste con esta tarjeta, cámbiale la cuenta.`],
    pagoFijo: (x) => ['Un pago fijo sin registrar', `${escapeHtml(x.recurrente.desc)} tocaba el ${fechaLarga(x.recurrente.proximaFecha)} y es por la misma cantidad. Al registrarlo, ponle la fecha en que lo cobró el banco.`],
    previoPendiente: () => ['Quedó pendiente del estado anterior', 'Según tus pagos, faltó cubrir esa cantidad el mes pasado. Tu banco la suma en este y Morralla no.'],
    pagoSinAplicar: () => ['Tu banco puede no haber aplicado este pago', 'Si es reciente, espera a que se refleje.'],
    reembolsoSinAplicar: () => ['Tu banco puede no haber aplicado este reembolso', 'Revisa si aparece en tu estado de cuenta.'],
    msiCompleta: () => ['El banco pudo cobrarla completa', 'La tienes a meses sin intereses. Revisa que tu banco la haya diferido.'],
    msiTerminada: () => ['Puede faltar una mensualidad', 'Para Morralla ya terminó en el corte anterior. Revisa el número de meses o la fecha de compra.'],
};
function causaHTML(x) {
    const [t, d] = TEXTO[x.tipo](x);
    return `<div class="con-causa"><b>${t}</b><p>${d}</p>${x.txs.map(tx => `<button class="con-tx" data-action="verTx" data-id="${escapeHtml(tx.id)}"><span>${escapeHtml(tx.desc || 'Movimiento')}<small>${fechaCorta(tx.fecha)}</small></span><b class="num privado">${money(Math.abs(tx.monto))}</b>${icon('chevron-right')}</button>`).join('')}
        ${x.recurrente ? '<button class="btn btn-soft btn-sm" data-action="conPagoFijo" data-id="' + escapeHtml(x.recurrente.id) + '">Ver pagos fijos</button>' : ''}</div>`;
}

const lineasDe = (c) => lineasEstado(c, sel.transacciones(), e.corte, e.conPagos);

// Lo que queda sin palomear, y si explica la diferencia.
function restoHTML(c, sin = lineasDe(c).filter(l => !e.vistos.has(l.tx.id))) {
    if (!e.vistos.size) return '';
    const { dif } = calcular(c), total = sumaLineas(sin);
    const cuadra = dif !== null && Math.abs(dif) >= 1 && sin.length > 0 && Math.abs(total - dif) < 0.02;
    return `<p class="con-resto ${cuadra ? 'bien' : ''}">Sin palomear: <b class="privado">${money(total)}</b>${cuadra ? ' · es justo la diferencia' : ''}</p>`;
}

// Lista para comparar contra el estado de cuenta: se palomea lo que sí aparece.
function lineasHTML(c) {
    const lineas = lineasDe(c);
    const clave = (l) => l.tx.id;
    const sin = lineas.filter(l => !e.vistos.has(clave(l)));
    const TIPO = { msi: 'Mensualidad', reembolso: 'Reembolso', pago: 'Pago' };
    return `<section class="card con-lista">
        <div class="card-head"><h2 class="card-title">Lo que cuenta Morralla</h2><span class="card-meta">${lineas.length - sin.length} de ${lineas.length}</span></div>
        ${lineas.length ? `<p class="hint">Palomea lo que sí aparezca en tu estado de cuenta. Lo que quede sin palomear es lo que hay que revisar.</p>
        <div class="lista">${lineas.map(l => {
            const visto = e.vistos.has(clave(l));
            return `<div class="fila con-linea ${visto ? 'visto' : ''}"><button class="con-check" role="checkbox" aria-checked="${visto}" aria-label="${escapeHtml(l.tx.desc || 'Movimiento')}: aparece en el banco" data-action="conVisto" data-id="${escapeHtml(l.tx.id)}"><i>${visto ? icon('check') : ''}</i></button>
                <button class="con-cuerpo" data-action="verTx" data-id="${escapeHtml(l.tx.id)}"><span class="fila-body"><span class="fila-titulo">${escapeHtml(l.tx.desc || 'Movimiento')}</span><span class="fila-sub">${[fechaCorta(l.tx.fecha), TIPO[l.clase]].filter(Boolean).join(' · ')}</span></span>
                <span class="num privado ${l.monto < 0 ? 'pos' : ''}">${l.monto < 0 ? '−' : ''}${money(Math.abs(l.monto))}</span></button></div>`;
        }).join('')}</div>
        <div id="con-resto">${restoHTML(c, sin)}</div>`
            : vacioHTML('list', 'No hay movimientos en ese estado.')}
    </section>`;
}

const pintar = () => setUi({});
on('conCorte', (el) => { e.corte = el.dataset.v; e.texto = ''; e.favor = false; e.vistos = new Set(); pintar(); });
on('conModo', (el) => { e.conPagos = !!el.dataset.v; e.texto = ''; e.favor = false; pintar(); });
on('conFavor', (el) => { e.favor = !!el.dataset.v; pintar(); });
on('conVisto', (el) => {
    const id = el.dataset.id;
    if (!e.vistos.delete(id)) e.vistos.add(id);
    pintar();
    document.querySelector(`[data-action="conVisto"][data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
});
// Mientras se escribe solo cambia el resultado, para no perder el teclado.
on('conBanco', (el) => { 
    const c = sel.cuenta(e.id);
    e.texto = el.value;
    document.getElementById('con-res').innerHTML = resultadoHTML(c);
    const resto = document.getElementById('con-resto');
    if (resto) resto.innerHTML = restoHTML(c);
}, 'input');
on('conGuardar', async () => {
    const c = sel.cuenta(e.id);
    await guardarConciliado(e.id, { corte: e.corte, monto: segunMorralla(c, sel.transacciones(), e.corte) });
    toast('Listo: este estado quedó conciliado');
    location.hash = `#/cuenta/${encodeURIComponent(e.id)}`;
});
on('conRegistrar', () => {
    const { dif } = calcular(sel.cuenta(e.id));
    abrirRegistro({ tipo: 'gasto', monto: Math.abs(dif), cuentaId: e.id, fecha: e.corte });
});
on('conPagoFijo', (el) => {
    const r = sel.recurrentes().find(x => x.id === el.dataset.id);
    if (r) location.hash = '#/planear/recurrentes';
});
