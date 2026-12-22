import { sel, setUi } from '../core/store.js';
import { on } from '../core/eventos.js';
import { guardarAjustes } from '../core/actions.js';
import { icon } from '../lib/icons.js';
import { money, moneyPartes, pct, escapeHtml, nombreMes, nombreMesAnio, cuandoRelativo } from '../lib/format.js';
import { pendienteRevisar } from '../components/por-revisar.js';
import { cuentaFilaHTML, vacioHTML, vacioTlacoHTML, colorCategoria } from '../components/piezas.js';
import { barrasIngresosGastos, sparkline, donaCategorias, MAX_SERIES } from '../components/graficas.js';
import { seriePatrimonio } from '../domain/saldos.js';
import { resumenMes, serieMensual, variacion } from '../domain/analisis.js';
import { loQueViene } from '../domain/calendario.js';
import { totalApartado } from '../domain/apartados.js';
import { bloquesInicio, moverBloque, alternarBloque } from '../domain/bloques.js';
import { resumenPendiente } from '../components/resumen-mes.js';
import { contar } from '../components/efectos.js';
import { apartadoHTML } from '../components/apartados.js';
import { bibliotecaPendiente } from '../components/biblioteca-cuentas.js';
import { deudasTerceros } from '../domain/terceros.js';
import { proyectarFinDeMes } from '../domain/proyeccion.js';
import { pendientes } from '../domain/recurrentes.js';
import { mesKey, sumarMeses, hoyISO, diasEntre } from '../domain/fechas.js';

export const titulo = () => {
    const nombre = (sel.perfil().nombre || '').split(' ')[0];
    return { titulo: 'Inicio', subtitulo: nombre ? `Hola, ${nombre}` : '' };
};

function heroHTML() {
    const p = sel.patrimonio();
    const serie = seriePatrimonio(sel.cuentas(), sel.transacciones(), 6);
    const antes = serie[serie.length - 2]?.neto;
    const v = variacion(p.neto, antes);
    const partes = moneyPartes(p.neto);
    const delta = v == null || !isFinite(v) ? '' : `<span class="badge ${v >= 0 ? 'badge-pos' : 'badge-neg'}">${icon(v >= 0 ? 'trending-up' : 'trending-down')}${pct(Math.abs(v), 1)} vs. mes anterior</span>`;
    return `<section class="card hero">
        <div class="hero-top">
            <div>
                <p class="card-meta">Tu dinero en total</p>
                <p class="hero-total num privado" id="hero-total">${partes.signo}${partes.entero}<span class="cent">${partes.decimales}</span></p>
                ${delta}
            </div>
            <div class="hero-spark"><canvas id="spark-neto" aria-label="Tendencia del patrimonio"></canvas></div>
        </div>
        <div class="hero-stats">
            <div><small>Lo que tienes${p.teDeben ? ' (y te deben)' : ''}</small><b class="num privado">${money(p.activos + p.teDeben)}</b></div>
            <div><small>Lo que debes</small><b class="num privado">${money(p.deudasPropias)}</b>${p.msiFuturo ? `<small class="hero-msi">+ <span class="privado">${money(p.msiFuturo)}</span> en MSI</small>` : ''}</div>
            <div><small>Crédito disponible</small><b class="num privado">${money(p.creditoLibre)}</b></div>
        </div>
    </section>`;
}

function cuentasHTML() {
    const cuentas = sel.cuentas();
    if (!cuentas.length) return `<section class="card">${vacioTlacoHTML('contento', '¡Hola! Soy Tlaco', 'Agrega tu primera cuenta y aquí verás tu dinero, tus movimientos y lo que viene.', `<button class="btn btn-primary" data-action="nuevaCuenta">${icon('plus')}Agregar cuenta</button>`)}</section>`;
    // En Inicio no se muestran las cuentas en ceros (en Cuentas sí).
    const enCeros = (c) => Math.abs(sel.saldo(c.id)) < 0.005;
    const visibles = cuentas.filter(c => !enCeros(c));
    const ocultas = cuentas.length - visibles.length;
    const deb = visibles.filter(c => c.tipo !== 'credito');
    const cre = visibles.filter(c => c.tipo === 'credito');
    const bloque = (titulo, lista) => lista.length ? `<div><p class="lista-label">${titulo}</p><div class="lista">${lista.map(c => cuentaFilaHTML(c) + apartadoHTML(c)).join('')}</div></div>` : '';
    return `<section class="card">
        <div class="card-head"><h2 class="card-title">Cuentas</h2><a class="link" href="#/cuentas">Administrar${icon('chevron-right')}</a></div>
        <div class="cuentas-cols">${bloque('Débito y efectivo', deb)}${bloque('Crédito', cre)}</div>
        ${ocultas ? `<a class="hint cuentas-ocultas" href="#/cuentas">${ocultas === 1 ? '1 cuenta en ceros no se muestra' : `${ocultas} cuentas en ceros no se muestran`} · verlas en Cuentas</a>` : ''}
        <button class="btn btn-soft btn-sm" data-action="nuevaCuenta" style="margin-top:12px;">${icon('plus')}Agregar cuenta</button>
    </section>`;
}

function mesHTML() {
    const key = mesKey();
    const txs = sel.transacciones();
    const act = resumenMes(txs, key), ant = resumenMes(txs, sumarMeses(key, -1));
    const delta = (a, b, subirBueno) => {
        const v = variacion(a, b);
        if (v == null || !isFinite(v)) return '<small class="muted">—</small>';
        const bueno = (v >= 0) === subirBueno;
        return `<small class="${v === 0 ? 'muted' : bueno ? 'pos' : 'neg'}">${v >= 0 ? '↑' : '↓'} ${pct(Math.abs(v))}</small>`;
    };
    return `<section class="card">
        <div class="card-head"><h2 class="card-title">Este mes</h2><span class="card-meta">${nombreMesAnio(key)}</span></div>
        <div class="kpis">
            <div class="kpi"><span class="kpi-label"><i style="background:var(--series-1)"></i>Ingresos</span><b class="num privado">${money(act.ingresos)}</b>${delta(act.ingresos, ant.ingresos, true)}</div>
            <div class="kpi"><span class="kpi-label"><i style="background:var(--series-2)"></i>Gastos</span><b class="num privado">${money(act.gastos)}</b>${delta(act.gastos, ant.gastos, false)}</div>
            <div class="kpi"><span class="kpi-label">Balance</span><b class="num privado ${act.balance > 0 ? 'pos' : act.balance < 0 ? 'neg' : ''}">${act.balance > 0 ? '+' : ''}${money(act.balance)}</b><small class="muted">vs. ${nombreMes(sumarMeses(key, -1), 'short').toLowerCase()}: ${money(ant.balance)}</small></div>
        </div>
        <div class="leyenda" style="margin-top:18px;"><span><i style="background:var(--series-1)"></i>Ingresos</span><span><i style="background:var(--series-2)"></i>Gastos</span><span class="muted">Últimos 6 meses</span></div>
        <div class="grafica" style="height:190px;"><canvas id="barras-mes" aria-label="Ingresos y gastos de los últimos 6 meses"></canvas></div>
    </section>`;
}

// Pagos, cortes e ingresos en una sola lista por fecha.
const MAX_VIENE = 8;
function vieneHTML() {
    const recs = sel.recurrentes();
    const pend = pendientes(recs);
    const items = loQueViene({ cuentas: sel.cuentas(), transacciones: sel.transacciones(), recurrentes: recs });
    const resto = items.length - MAX_VIENE;
    return `<section class="card">
        <div class="card-head"><h2 class="card-title">Lo que viene</h2>${pend.length > 1 ? `<button class="link" data-action="generarPendientes">Registrar todos (${pend.length})</button>` : `<a class="link" href="#/planear/calendario">Calendario${icon('chevron-right')}</a>`}</div>
        ${items.length ? `<div class="lista">${items.slice(0, MAX_VIENE).map(filaViene).join('')}</div>` : vacioHTML('calendar', 'Nada pendiente en los próximos 20 días.')}
        ${resto > 0 ? `<a class="hint lv-mas" href="#/planear/calendario">Y ${resto} más en los próximos 20 días · ver calendario</a>` : ''}
    </section>`;
}

function filaViene(e) {
    const [dia, mes] = [Number(e.fecha.slice(8)), nombreMes(e.fecha.slice(0, 7), 'short').toLowerCase().replace('.', '')];
    const dias = diasEntre(hoyISO(), e.fecha);
    const cuando = cuandoRelativo(e.fecha);
    const cuenta = sel.cuenta(e.cuentaId)?.nombre || 'Sin cuenta';
    const sub = e.tipo === 'pago' ? `${e.atrasado ? 'Vencida' : `Vence ${cuando}`}${e.estimado ? ' · estimado, aún no corta' : ''}${e.abonado > 0 ? ` · abonado <span class="privado">${money(e.abonado)}</span>` : ''}`
        : e.tipo === 'corte' ? `Cierra el estado ${cuando}`
        : `${e.atrasado ? `Pendiente desde ${cuando.replace('hace ', '')}` : cuando.charAt(0).toUpperCase() + cuando.slice(1)} · ${escapeHtml(cuenta)}`;
    const ingreso = e.tipo === 'recurrente' && !e.sale;
    const boton = e.primera ? `<button class="btn ${dias <= 0 ? 'btn-primary' : 'btn-soft'} btn-sm" data-action="generarRecurrente" data-id="${escapeHtml(e.recurrenteId)}" style="margin-top:4px;">${dias <= 0 ? 'Registrar' : 'Registrar ya'}</button>` : '';
    const aviso = e.tipo === 'pago' && dias <= 3 ? `<span class="badge ${dias < 0 ? 'badge-neg' : 'badge-warn'}">${dias < 0 ? 'Atrasado' : dias === 0 ? 'Hoy' : `${dias} d`}</span>` : '';
    const cuerpo = `<div class="lv-fecha ${e.atrasado ? 'neg' : ''}"><b>${dia}</b><small>${mes}</small></div>
        <div class="fila-body"><div class="fila-titulo">${escapeHtml(e.titulo)}</div><div class="fila-sub">${sub}</div></div>
        <div class="fila-der">${e.monto == null ? '' : `<span class="num privado ${ingreso ? 'pos' : ''}">${ingreso ? '+' : '−'}${money(e.monto)}</span>`}${aviso}${boton}</div>`;
    return e.tipo === 'recurrente' ? `<div class="fila">${cuerpo}</div>` : `<a class="fila fila-link" href="#/cuenta/${encodeURIComponent(e.cuentaId)}">${cuerpo}</a>`;
}

// Categorías del mes; si hay más que colores, las menores se agrupan en "Otras".
export function datosCategoriasMes(key = mesKey()) {
    const { porCategoria, gastos } = resumenMes(sel.transacciones(), key);
    let filas = Object.entries(porCategoria).map(([id, monto]) => ({ id, monto, nombre: sel.categoria(id).nombre, icono: sel.categoria(id).icono, color: colorCategoria(id) }))
        .sort((a, b) => b.monto - a.monto);
    if (filas.length > MAX_SERIES) {
        const resto = filas.slice(MAX_SERIES - 1);
        filas = [...filas.slice(0, MAX_SERIES - 1), { id: '_otras', nombre: 'Otras', icono: 'box', monto: resto.reduce((a, f) => a + f.monto, 0), color: 'var(--line-strong)' }];
    }
    return { filas, total: gastos };
}

function categoriasHTML() {
    const { filas, total } = datosCategoriasMes();
    return `<section class="card">
        <div class="card-head"><h2 class="card-title">Gastos por categoría</h2><a class="link" href="#/analisis">Análisis${icon('chevron-right')}</a></div>
        <div class="dona-layout">
            <div class="dona"><canvas id="dona-cat" aria-label="Gastos por categoría"></canvas></div>
            <ul class="leyenda-lista">${filas.length ? filas.map(f => `<li><i style="background:${f.color}"></i><span class="ll-nombre">${escapeHtml(f.nombre)}</span><span class="num privado">${money(f.monto)}</span><span class="ll-pct num">${total ? Math.round(f.monto / total * 100) : 0}%</span></li>`).join('') : '<li class="muted">Sin gastos este mes.</li>'}</ul>
        </div>
    </section>`;
}

// Proyección de fin de mes con tu dinero disponible (débito y efectivo).
function proyeccionActual() {
    return proyectarFinDeMes({ cuentas: sel.cuentas(), saldos: sel.saldos(), transacciones: sel.transacciones(), recurrentes: sel.recurrentes() });
}

function finMesHTML() {
    if (!sel.cuentas().some(c => c.tipo !== 'credito')) return '';
    const p = proyeccionActual();
    const apartado = totalApartado(sel.cuentas(), sel.saldos());
    const dia = Number(p.minimo.fecha.slice(8));
    const titular = p.negativo
        ? `<p class="fin-titular neg">El día ${dia} te faltarían <span class="num privado">${money(Math.abs(p.minimo.saldo))}</span></p>`
        : `<p class="fin-titular">Cierras con <span class="num privado ${p.cierre >= p.disponible ? 'pos' : ''}">${money(p.cierre)}</span></p>`;
    const chip = (signo, texto, monto) => monto ? `<span class="fin-chip"><b class="${signo === '+' ? 'pos' : ''}">${signo}</b>${texto} <span class="num privado">${money(monto)}</span></span>` : '';
    return `<section class="card">
        <div class="card-head"><h2 class="card-title">Fin de mes</h2><span class="card-meta">${p.diasRestantes ? `Faltan ${p.diasRestantes} día${p.diasRestantes === 1 ? '' : 's'}` : 'Hoy cierra el mes'}</span></div>
        ${titular}
        <p class="hint" style="margin-top:2px;">Hoy tienes <span class="privado">${money(p.disponible)}</span> disponibles en débito y efectivo${apartado ? ` (<span class="privado">${money(apartado)}</span> son tu apartado)` : ''}${p.negativo ? '' : `; tu punto más bajo será el día ${dia} (<span class="privado">${money(p.minimo.saldo)}</span>)`}.</p>
        <div class="grafica" style="height:70px; margin:12px 0 10px;"><canvas id="spark-fin" aria-label="Saldo disponible proyectado hasta fin de mes"></canvas></div>
        <div class="fin-chips">
            ${chip('+', 'Ingresos programados', p.detalle.ingresos)}
            ${chip('−', 'Pagos de tarjeta', p.detalle.tarjetas)}
            ${chip('−', 'Pagos fijos', p.detalle.recurrentes)}
            ${chip('−', `Gasto diario (${money(p.diario)})`, p.detalle.variable)}
        </div>
    </section>`;
}

// Se ofrece el resumen del mes que terminó hasta que lo veas.
// Pendientes de Inicio en una sola fila: pagos por revisar, el resumen del mes
// listo y quien ya debió pagarte. Así "Tu dinero en total" queda siempre arriba.
function pendientesHTML() {
    const items = [];
    const rev = pendienteRevisar();
    if (rev) items.push({ attrs: 'data-action="abrirPorRevisar"', icono: 'credit-card', tono: 'warn', titulo: `${rev.n} por revisar`, sub: `<span class="privado">${money(rev.total)}</span> · Apple Pay` });
    const vencidas = deudasTerceros(sel.cuentas(), sel.transacciones()).filter(d => !d.saldada && d.vencido > 0);
    if (vencidas.length) items.push({
        attrs: 'data-action="irA" data-href="#/te-deben"', icono: 'share', tono: 'warn',
        titulo: vencidas.length === 1 ? `${escapeHtml(vencidas[0].nombre)} ya debió pagarte` : `${vencidas.length} te deben`,
        sub: `<span class="privado">${money(vencidas.reduce((a, d) => a + d.vencido, 0))}</span> · registrar abono`,
    });
    const key = resumenPendiente();
    if (key) items.push({ attrs: `data-action="anResumen" data-mes="${key}" data-pendiente`, icono: 'sparkle', tono: 'accent', titulo: `Tu ${nombreMes(key).toLowerCase()} en resumen`, sub: 'Ya está listo' });
    const logos = bibliotecaPendiente();
    if (logos) items.push({ attrs: 'data-action="abrirBiblioteca"', icono: 'landmark', tono: 'info', titulo: 'Logos de tus cuentas', sub: `${logos} por elegir: el tuyo o el de la biblioteca` });
    if (!items.length) return '';
    return `<div class="pendientes ${items.length === 1 ? 'uno' : ''}">${items.map(it => `<button class="pendiente" ${it.attrs}>
        <span class="pendiente-ico tono-${it.tono}">${icon(it.icono)}</span>
        <span class="pendiente-txt"><b>${it.titulo}</b><small>${it.sub}</small></span>
    </button>`).join('')}</div>`;
}

// ---------- Bloques: orden y visibilidad ----------
const PINTAR = { cuentas: cuentasHTML, viene: vieneHTML, mes: mesHTML, finmes: finMesHTML, categorias: categoriasHTML };
const MEDIOS = ['viene', 'categorias'];   // en computadora van lado a lado si están los dos
let editando = false;
export function alEntrar() { editando = false; }

function bloquesHTML() {
    const bloques = bloquesInicio(sel.ajustes().inicio);
    if (editando) return `<section class="card">
        <p class="hint" style="margin-bottom:6px;">Ordena los bloques con las flechas y oculta los que no uses.</p>
        ${bloques.map((b, i) => {
            const btn = (accion, ico, texto, extra = '') => `<button class="icon-btn" data-action="${accion}" data-id="${b.id}" ${extra} aria-label="${texto} ${b.nombre}">${icon(ico)}</button>`;
            return `<div class="bloque-ed ${b.oculto ? 'oculto' : ''}"><b>${b.nombre}</b>
                ${btn('iniMover', 'arrow-up', 'Subir', `data-paso="-1" ${i === 0 ? 'disabled' : ''}`)}${btn('iniMover', 'arrow-down', 'Bajar', `data-paso="1" ${i === bloques.length - 1 ? 'disabled' : ''}`)}
                ${btn('iniOcultar', b.oculto ? 'eye-off' : 'eye', b.oculto ? 'Mostrar' : 'Ocultar')}</div>`;
        }).join('')}
    </section>`;
    const visibles = bloques.filter(b => !b.oculto);
    const par = MEDIOS.every(id => visibles.some(b => b.id === id));
    return `<div class="inicio-bloques">${visibles.map(b => {
        const html = PINTAR[b.id]();
        return html ? `<div class="${par && MEDIOS.includes(b.id) ? 'medio' : ''}">${html}</div>` : '';
    }).join('')}</div>`;
}

export function render() {
    return `${pendientesHTML()}${heroHTML()}
        <div class="inicio-barra"><button class="btn ${editando ? 'btn-primary' : 'btn-soft'} btn-sm" data-action="iniEditar">${icon(editando ? 'check' : 'settings')}${editando ? 'Listo' : 'Personalizar'}</button></div>
        ${bloquesHTML()}`;
}

on('iniEditar', () => { editando = !editando; setUi({}); });
// Tras guardar se repinta la vista: el foco vuelve al mismo botón.
async function guardarBloques(el, inicio) {
    const { action, id, paso } = el.dataset;
    await guardarAjustes({ inicio });
    document.querySelector(`[data-action="${action}"][data-id="${id}"]${paso ? `[data-paso="${paso}"]` : ''}`)?.focus({ preventScroll: true });
}
on('iniMover', (el) => guardarBloques(el, moverBloque(sel.ajustes().inicio, el.dataset.id, Number(el.dataset.paso))));
on('iniOcultar', (el) => guardarBloques(el, alternarBloque(sel.ajustes().inicio, el.dataset.id)));

// El patrimonio cuenta desde la última cifra que viste cuando cambia.
let netoMostrado = null;

export function montar() {
    const neto = sel.patrimonio().neto;
    if (netoMostrado != null && Math.abs(netoMostrado - neto) > 0.009) contar(document.getElementById('hero-total'), netoMostrado, neto);
    netoMostrado = neto;
    const serie = seriePatrimonio(sel.cuentas(), sel.transacciones(), 6);
    sparkline(document.getElementById('spark-neto'), serie.map(s => s.neto), 'sobre-acento');
    const fin = document.getElementById('spark-fin');
    if (fin) { const p = proyeccionActual(); sparkline(fin, p.serie.map(x => x.saldo), p.negativo ? 'neg' : 'accent'); }
    const meses = serieMensual(sel.transacciones(), 6);
    barrasIngresosGastos(document.getElementById('barras-mes'), meses.map(m => nombreMes(m.mes, 'short')), meses.map(m => m.ingresos), meses.map(m => m.gastos));
    const { filas, total } = datosCategoriasMes();
    const resuelto = filas.map(f => ({ ...f, color: f.color.startsWith('var(') ? getComputedStyle(document.documentElement).getPropertyValue(f.color.slice(4, -1)).trim() : f.color }));
    donaCategorias(document.getElementById('dona-cat'), resuelto, total);
}
