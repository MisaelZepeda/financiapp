// Apartado de una cuenta: tarjeta en su detalle y hoja para ponerlo o cambiarlo.

import { sel } from '../core/store.js';
import { on } from '../core/eventos.js';
import { guardarApartado } from '../core/actions.js';
import { icon } from '../lib/icons.js';
import { money, escapeHtml } from '../lib/format.js';
import { estadoApartado } from '../domain/apartados.js';
import { abrirHoja, cerrarHoja, hojaAbierta, toast } from './capas.js';

// Barra con lo apartado y lo que queda (también en la fila de la cuenta en Inicio).
export function apartadoHTML(c) {
    const a = estadoApartado(c, sel.saldo(c.id));
    if (!a) return '';
    const total = a.cubierto + a.libre;
    return `<div class="apartado">
        <div class="barra sm"><i style="width:${total > 0 ? a.cubierto / total * 100 : 0}%;${a.usado ? ' background:var(--warn)' : ''}"></i></div>
        <div class="apartado-pie"><span>${icon('lock')}Apartado: <b class="privado">${money(a.monto)}</b></span><span>Sin apartar: <b class="privado">${money(a.libre)}</b></span></div>
        ${a.usado ? `<p class="apartado-aviso">${icon('alert-triangle')}<span>Estás usando <b class="privado">${money(a.usado)}</b> de tu ahorro</span></p>` : ''}
    </div>`;
}

export function tarjetaApartadoHTML(c) {
    if (c.tipo === 'credito') return '';
    const meta = sel.metas().find(m => m.id === c.apartadoMetaId);
    const tiene = !!estadoApartado(c, sel.saldo(c.id));
    return `<section class="card">
        <div class="card-head"><h2 class="card-title">Apartado</h2><button class="link" data-action="editarApartado" data-id="${escapeHtml(c.id)}">${tiene ? `${icon('edit')}Cambiar` : `${icon('plus')}Apartar dinero`}</button></div>
        ${tiene ? `${apartadoHTML(c)}${meta ? `<p class="hint">Cuenta para tu meta «${escapeHtml(meta.nombre)}».</p>` : ''}`
            : '<p class="hint">Marca una parte como ahorro sin moverla del banco. Tu saldo no cambia.</p>'}
    </section>`;
}

// ---------- Hoja ----------
let estado = null;   // { id, metaId, yaAbonado }

function metaHTML() {
    const metas = sel.metas();
    if (!metas.length) return '';
    const m = metas.find(x => x.id === estado.metaId);
    const chip = (accion, v, texto, activo) => `<button type="button" class="chip chip-sm ${activo ? 'activo' : ''}" aria-pressed="${activo}" data-action="${accion}" data-v="${escapeHtml(v)}">${escapeHtml(texto)}</button>`;
    return `<div class="field"><span class="label">¿Cuenta para una meta? (opcional)</span>
            <div class="chips">${chip('apMeta', '', 'Ninguna', !m)}${metas.map(x => chip('apMeta', x.id, x.nombre, x === m)).join('')}</div></div>
        ${m?.abonado > 0 ? `<div class="field"><span class="label">Esa meta ya tiene <span class="privado">${money(m.abonado)}</span> abonados. ¿Es este mismo dinero?</span>
            <div class="chips">${chip('apMismo', '1', 'Sí, es el mismo', estado.yaAbonado)}${chip('apMismo', '', 'No, súmalo', !estado.yaAbonado)}</div>
            <span class="hint">${estado.yaAbonado ? 'No se contará dos veces.' : 'Se suma a lo que ya llevas.'}</span></div>` : ''}`;
}
const repintar = () => { const el = hojaAbierta()?.querySelector('#ap-meta'); if (el && estado) el.innerHTML = metaHTML(); };

on('editarApartado', (el) => {
    const c = sel.cuenta(el.dataset.id);
    if (!c) return;
    const a = estadoApartado(c, sel.saldo(c.id));
    estado = { id: c.id, metaId: c.apartadoMetaId || null, yaAbonado: !!c.apartadoYaAbonado };
    abrirHoja({
        titulo: `Apartado en ${c.nombre}`,
        html: `<form data-submit="guardarApartado">
            <div class="field"><label for="ap-monto">¿Cuánto quieres apartar?</label>
                <input id="ap-monto" name="monto" class="ap-monto num" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${a?.monto || ''}">
                <span class="hint">Esta cuenta tiene <span class="privado">${money(sel.saldo(c.id))}</span>. El dinero no se mueve y no cuenta como gasto.</span></div>
            <div id="ap-meta">${metaHTML()}</div>
            <div class="hoja-foot">${a ? '<button type="button" class="btn btn-danger-soft" data-action="quitarApartado">Quitar</button>' : ''}
                <button type="submit" class="btn btn-primary">Guardar</button></div>
        </form>`,
        alCerrar: () => { estado = null; },
    });
});
on('apMeta', (el) => { estado.metaId = el.dataset.v || null; repintar(); });
on('apMismo', (el) => { estado.yaAbonado = !!el.dataset.v; repintar(); });
on('guardarApartado', async (form) => {
    const texto = form.elements.monto.value.replace(/[$,\s]/g, '');
    const monto = Math.round(Number(texto) * 100) / 100;
    if (!(monto > 0)) return toast('Escribe cuánto quieres apartar', { tipo: 'error' });
    if (monto > sel.saldo(estado.id)) return toast(`En la cuenta solo hay ${money(sel.saldo(estado.id))}`, { tipo: 'error' });
    const { id, metaId, yaAbonado } = estado;
    await guardarApartado(id, { monto, metaId, yaAbonado: !!metaId && yaAbonado });
    cerrarHoja(); toast(`Apartaste ${money(monto)}`);
}, 'submit');
on('quitarApartado', async () => {
    const { id } = estado;
    await guardarApartado(id, null);
    cerrarHoja(); toast('Apartado quitado. Tu dinero sigue en la cuenta');
});
