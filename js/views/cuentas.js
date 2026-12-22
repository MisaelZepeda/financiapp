import { sel } from '../core/store.js';
import { icon } from '../lib/icons.js';
import { money } from '../lib/format.js';
import { cuentaFilaHTML, vacioTlacoHTML, tarjetaVisualHTML } from '../components/piezas.js';

export const titulo = () => ({ titulo: 'Cuentas', subtitulo: 'Débito, efectivo y crédito' });

export function render() {
    const cuentas = sel.cuentas();
    const p = sel.patrimonio();
    const grupo = (t, lista, total, etiqueta, pie = '') => lista.length ? `<section class="card">
        <div class="card-head"><h2 class="card-title">${t}</h2><span class="card-meta">${etiqueta} <b class="num privado" style="color:var(--text)">${money(total)}</b></span></div>
        <div class="lista">${lista.map(c => cuentaFilaHTML(c)).join('')}</div>${pie}
    </section>` : '';
    if (!cuentas.length) return `<section class="card">${vacioTlacoHTML('contento', 'Agrega tu primera cuenta', 'Puede ser tu nómina, tu efectivo o una tarjeta. Con su saldo de hoy basta para empezar.', `<button class="btn btn-primary" data-action="nuevaCuenta">${icon('plus')}Nueva cuenta</button>`)}</section>`;
    return `
        <div class="acciones-top"><button class="btn btn-primary" data-action="nuevaCuenta">${icon('plus')}Nueva cuenta</button></div>
        <div class="tv-carrusel" aria-label="Tus tarjetas">${cuentas.map(c => tarjetaVisualHTML(c, { enlace: true })).join('')}</div>
        <div class="stack">
            ${grupo('Débito y efectivo', cuentas.filter(c => c.tipo !== 'credito'), p.activos, 'Total')}
            ${grupo('Tarjetas de crédito', cuentas.filter(c => c.tipo === 'credito'), p.deudas, 'Deuda', `<a class="btn btn-soft btn-block cp-acceso" href="#/comprar">${icon('credit-card')}¿Con cuál pago?</a>`)}
        </div>`;
}
