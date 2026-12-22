// Antes de comprar: con qué tarjeta pagarías más tarde y cómo quedarían los próximos
// pagos. Solo calcula fechas y compromisos ya registrados; no opina si conviene gastar.

import { hoyISO, mesKey, sumarMeses, sumarDias, diasEntre, fechaEnMes } from './fechas.js';
import { primerCorteDesde, fechaPagoDe, estadoPago, montoEstado, abonadoDesde, estaMarcada } from './tarjetas.js';

const r2 = (n) => Math.round(n * 100) / 100;

// Tarjetas ordenadas por los días que tendrías para pagar una compra hecha en `fecha`.
// → [{ cuenta, corte, fechaPago, dias, disponible, alcanza, siPasa }]
//   siPasa: fecha límite si el banco la registra después del corte (solo si corta hoy o mañana).
// Las que no tienen fechas van al final con `fechaPago: null`; las que no alcanzan el límite, antes de ellas.
export function compararTarjetas(cuentas, saldos, { monto = 0, fecha = hoyISO() } = {}) {
    return cuentas.filter(c => c.tipo === 'credito').map(cuenta => {
        const disponible = Number(cuenta.limite) > 0 ? r2(Number(cuenta.limite) - (Number(saldos[cuenta.id]) || 0)) : null;
        const base = { cuenta, disponible, alcanza: disponible === null || monto <= disponible };
        if (!cuenta.diaCorte || !cuenta.diaPago) return { ...base, corte: null, fechaPago: null, dias: null, siPasa: null };
        const corte = primerCorteDesde(cuenta, fecha);
        const fechaPago = fechaPagoDe(cuenta, corte);
        const siPasa = diasEntre(fecha, corte) <= 1 ? fechaPagoDe(cuenta, primerCorteDesde(cuenta, sumarDias(corte, 1))) : null;
        return { ...base, corte, fechaPago, dias: diasEntre(fecha, fechaPago), siPasa };
    }).sort((a, b) => !a.fechaPago - !b.fechaPago || b.alcanza - a.alcanza || b.dias - a.dias);
}

// Pagos de tarjeta por mes de vencimiento, desde el mes de `hoy`: lo que falta de los estados
// que ya cortaron y, en los que vienen, lo registrado hasta ahora (compras y mensualidades).
// → { 'AAAA-MM': monto }
export function pagosPorMes(cuentas, transacciones, hoy = new Date(), meses = 12) {
    const h = hoyISO(hoy), mes = mesKey(hoy), hasta = sumarMeses(mes, meses - 1);
    const total = {};
    for (let i = 0; i < meses; i++) total[sumarMeses(mes, i)] = 0;
    const sumar = (k, monto) => { if (k <= hasta) total[k < mes ? mes : k] = r2(total[k < mes ? mes : k] + monto); };
    cuentas.filter(c => c.tipo === 'credito' && c.diaCorte && c.diaPago).forEach(c => {
        const vigente = estadoPago(c, transacciones, hoy);
        if (vigente.pendiente > 0) sumar(mesKey(vigente.fechaPago), vigente.pendiente);   // lo vencido cuenta en este mes
        for (let i = -3; i < meses; i++) {
            const corte = fechaEnMes(sumarMeses(mes, i), c.diaCorte), vence = fechaPagoDe(c, corte);
            if (corte === vigente.corte || vence < h || estaMarcada(c, mesKey(corte))) continue;
            sumar(mesKey(vence), Math.max(0, r2(montoEstado(c, transacciones, corte) - (corte <= h ? abonadoDesde(c, transacciones, corte) : 0))));
        }
    });
    return total;
}

// Cómo quedarían los próximos pagos con una compra en `cuentaId` (msi 0 = de contado).
// → { mensualidad, meses: [{ mes, antes, despues, nuevo }], primerPago, ultimoPago }
// `meses` llega hasta el último pago de la compra (mínimo 4).
export function simularCompra({ cuentas, transacciones, cuentaId, monto, msi = 0, hoy = new Date() }) {
    const cuenta = cuentas.find(c => c.id === cuentaId);
    const n = Math.max(1, Number(msi) || 1), fecha = hoyISO(hoy);
    const primerCorte = primerCorteDesde(cuenta, fecha);
    const primerPago = fechaPagoDe(cuenta, primerCorte);
    const ultimoPago = fechaPagoDe(cuenta, fechaEnMes(sumarMeses(mesKey(primerCorte), n - 1), cuenta.diaCorte));
    const cuantos = Math.max(4, mesesHasta(mesKey(hoy), mesKey(ultimoPago)) + 1);
    const compra = { id: '_simulada', tipo: 'gasto', cuentaId, monto, fecha, ...(n > 1 ? { msi: n } : {}) };
    const antes = pagosPorMes(cuentas, transacciones, hoy, cuantos);
    const despues = pagosPorMes(cuentas, [...transacciones, compra], hoy, cuantos);
    return {
        mensualidad: r2(monto / n), primerPago, ultimoPago,
        meses: Object.keys(antes).sort().map(mes => ({ mes, antes: antes[mes], despues: despues[mes], nuevo: r2(despues[mes] - antes[mes]) })),
    };
}

function mesesHasta(a, b) {
    const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number);
    return (y2 - y1) * 12 + m2 - m1;
}
