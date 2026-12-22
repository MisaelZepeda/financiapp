// Conciliar una tarjeta con el banco: qué movimientos forman un estado de cuenta en
// Morralla y qué puede explicar la diferencia con lo que dice el banco. No cambia nada:
// solo propone dónde buscar.

import { cortePrevio, montoEstadoConSigno, montoEstado, abonadoDesde, mensualidadMSI, esPagoA, estaMarcada, ultimoCorte, estadoPago } from './tarjetas.js';
import { sumarDias, diasEntre, mesKey } from './fechas.js';

const r2 = (n) => Math.round(n * 100) / 100;
const num = (x) => Number(x) || 0;
const igual = (a, b) => Math.abs(a - b) < 0.02;      // tolera el redondeo de las mensualidades
const suma = (xs) => r2(xs.reduce((a, x) => a + x.monto, 0));
const PLAZOS_MSI = [3, 6, 9, 10, 12, 13, 15, 18, 20, 24];

// Los últimos `n` cortes, del más reciente al más viejo.
export function cortesRecientes(cuenta, hoy = new Date(), n = 3) {
    const lista = [ultimoCorte(cuenta, hoy)];
    while (lista.length < n) lista.push(cortePrevio(cuenta, lista[lista.length - 1]));
    return lista;
}

// Lo pendiente solo se compara en el estado que se está pagando ahora: en los
// anteriores, los pagos posteriores ya son de otros estados.
export function admitePendiente(cuenta, transacciones, corte, hoy = new Date()) {
    return corte === ultimoCorte(cuenta, hoy) || corte === estadoPago(cuenta, transacciones, hoy)?.corte;
}

// Movimientos que Morralla cuenta en el estado que cierra en `corte`. `monto` es su
// efecto: positivo si sube lo que debes, negativo si lo baja.
export function lineasEstado(cuenta, transacciones, corte, conPagos = false) {
    const desde = cortePrevio(cuenta, corte);
    const lineas = [];
    transacciones.forEach(tx => {
        if (conPagos && esPagoA(cuenta)(tx)) { if (tx.fecha >= corte) lineas.push({ tx, clase: 'pago', monto: -num(tx.monto) }); return; }
        if (tx.cuentaId !== cuenta.id) return;
        const enCiclo = tx.fecha > desde && tx.fecha <= corte;
        if (tx.tipo === 'gasto' && Number(tx.msi) > 1) {
            const m = mensualidadMSI(cuenta, tx, corte);
            if (m) lineas.push({ tx, clase: 'msi', monto: r2(m) });
        } else if (tx.tipo === 'gasto' && enCiclo) lineas.push({ tx, clase: 'compra', monto: num(tx.monto) });
        else if (tx.tipo === 'ingreso' && !tx.abonoDe && enCiclo) lineas.push({ tx, clase: 'reembolso', monto: -num(tx.monto) });
    });
    return lineas.sort((a, b) => b.tx.fecha.localeCompare(a.tx.fecha));
}

// Lo que dice Morralla. Con `conPagos`, lo que falta de ese estado; si no, su monto.
// Negativo = saldo a favor (la app lo muestra como $0, pero aquí importa).
export function segunMorralla(cuenta, transacciones, corte, conPagos = false) {
    const estado = montoEstadoConSigno(cuenta, transacciones, corte);
    return conPagos ? r2(estado - abonadoDesde(cuenta, transacciones, corte)) : estado;
}

// Qué puede explicar `diferencia` (Morralla − banco), lo más probable primero.
// → [{ tipo, txs, meses?, recurrente? }]. El texto de cada tipo vive en la vista.
export function posiblesCausas({ cuenta, transacciones, recurrentes = [], corte, conPagos = false, diferencia }) {
    const d = r2(diferencia), f = Math.abs(d);
    if (f < 0.02) return [];
    const desde = cortePrevio(cuenta, corte);
    const lineas = lineasEstado(cuenta, transacciones, corte, conPagos);
    const cargos = lineas.filter(l => l.monto > 0);
    const compras = cargos.filter(l => l.clase === 'compra');
    const causas = [];
    const usados = new Set();
    const agregar = (tipo, txs, extra = {}) => { txs.forEach(t => usados.add(t.id)); causas.push({ tipo, txs, ...extra }); };

    // Lo que quedó del estado anterior: Morralla no lo arrastra al siguiente, el banco sí.
    const pagosPrevios = transacciones.filter(t => esPagoA(cuenta)(t) && t.fecha >= desde && t.fecha < corte);
    const arrastre = r2(montoEstado(cuenta, transacciones, desde) - pagosPrevios.reduce((a, t) => a + num(t.monto), 0));

    if (d > 0) {
        // Morralla cuenta de más.
        compras.forEach((a, i) => {
            if (!igual(a.monto, f) || usados.has(a.tx.id)) return;
            const b = compras.slice(i + 1).find(x => igual(x.monto, a.monto) && Math.abs(diasEntre(x.tx.fecha, a.tx.fecha)) <= 3);
            if (b) agregar('repetido', [a.tx, b.tx]);
        });
        if (pagosPrevios.length && igual(-arrastre, f)) agregar('previoFavor', []);
        cargos.filter(l => igual(l.monto, f) && !usados.has(l.tx.id))
            .forEach(l => agregar(l.clase === 'compra' && l.tx.fecha >= sumarDias(corte, -3) ? 'cercaCorte' : 'sobra', [l.tx]));
        transacciones.filter(t => t.tipo === 'ingreso' && !t.abonoDe && t.cuentaId === cuenta.id && t.fecha > corte && t.fecha <= sumarDias(corte, 5) && igual(num(t.monto), f))
            .forEach(t => agregar('reembolsoDespues', [t]));
        pagosPrevios.filter(t => igual(num(t.monto), f)).forEach(t => agregar('pagoAntes', [t]));
        compras.forEach(l => {
            const meses = PLAZOS_MSI.find(n => igual(l.monto - l.monto / n, f));
            if (meses) agregar('eraMSI', [l.tx], { meses });
            if (igual(l.monto * 2, f)) agregar('alReves', [l.tx]);
        });
        if (!causas.length) combinaciones(cargos, f).forEach(c => agregar('varios', c.map(l => l.tx)));
    } else {
        // Al banco le aparece algo que Morralla no cuenta.
        transacciones.filter(t => t.tipo === 'gasto' && !(Number(t.msi) > 1) && igual(num(t.monto), f)).forEach(t => {
            if (t.cuentaId === cuenta.id) { if (t.fecha <= desde && t.fecha >= sumarDias(desde, -5)) agregar('corteAnterior', [t]); }
            else if (t.fecha > desde && t.fecha <= corte) agregar('otraCuenta', [t]);
        });
        recurrentes.filter(r => r.activo !== false && r.tipo !== 'ingreso' && r.cuentaId === cuenta.id && r.proximaFecha <= corte && igual(num(r.monto), f))
            .forEach(recurrente => agregar('pagoFijo', [], { recurrente }));
        if (!estaMarcada(cuenta, mesKey(desde)) && igual(arrastre, f)) agregar('previoPendiente', []);
        lineas.filter(l => l.monto < 0 && igual(-l.monto, f)).forEach(l => agregar(l.clase === 'pago' ? 'pagoSinAplicar' : 'reembolsoSinAplicar', [l.tx]));
        transacciones.filter(t => t.tipo === 'gasto' && t.cuentaId === cuenta.id && Number(t.msi) > 1 && t.fecha <= corte).forEach(t => {
            const actual = mensualidadMSI(cuenta, t, corte), mensual = num(t.monto) / Number(t.msi);
            if (actual && igual(num(t.monto) - mensual, f)) agregar('msiCompleta', [t]);
            if (!actual && igual(mensual, f) && mensualidadMSI(cuenta, t, desde)) agregar('msiTerminada', [t]);
        });
    }
    return causas.slice(0, 4);
}

// Dos o tres cargos que juntos suman `f`. Las ternas solo si no hay parejas.
function combinaciones(cargos, f) {
    const xs = cargos.filter(l => l.monto < f).slice(0, 80);
    const pares = [], ternas = [];
    for (let i = 0; i < xs.length && pares.length < 3; i++) for (let j = i + 1; j < xs.length && pares.length < 3; j++) {
        if (igual(xs[i].monto + xs[j].monto, f)) pares.push([xs[i], xs[j]]);
    }
    if (pares.length) return pares;
    for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) for (let k = j + 1; k < xs.length; k++) {
        if (igual(xs[i].monto + xs[j].monto + xs[k].monto, f) && ternas.push([xs[i], xs[j], xs[k]]) === 2) return ternas;
    }
    return ternas;
}

export { suma as sumaLineas };
