// Tarjetas de crédito: ciclo de corte, fecha de pago, pago para no generar
// intereses y compras a meses sin intereses (MSI).
//
// Modelo: cada corte cierra un estado de cuenta con las compras hechas desde
// el corte anterior. Ese estado se paga en su fecha límite: el día `diaPago`,
// `mesesPago` meses después del corte (0 = mismo mes, 1 = el siguiente, 2 = dos
// después). Las compras posteriores al último corte quedan "por facturar" y se
// pagarán en el siguiente ciclo. Con un mes o más de plazo puede haber dos
// estados abiertos a la vez: el que vence y el que acaba de cortar.

import { hoyISO, mesKey, fechaEnMes, sumarMeses, sumarDias, diasEntre, aFecha } from './fechas.js';

const dia = (c) => c.diaCorte || 1;

// Fecha (ISO) del último corte en o antes de hoy.
export function ultimoCorte(cuenta, hoy = new Date()) {
    const mes = mesKey(hoy);
    const esteMes = fechaEnMes(mes, dia(cuenta));
    return esteMes <= hoyISO(hoy) ? esteMes : fechaEnMes(sumarMeses(mes, -1), dia(cuenta));
}

export function cortePrevio(cuenta, corte) {
    return fechaEnMes(sumarMeses(mesKey(corte), -1), dia(cuenta));
}

export const MAX_MESES_PAGO = 2;

// Plazo que se supone si la tarjeta no lo tiene guardado: si el día de pago va
// después del de corte, el mismo mes; si no, el siguiente.
export const plazoPorDefecto = (diaCorte, diaPago) => (Number(diaPago) > (Number(diaCorte) || 1) ? 0 : 1);

// Meses entre el corte y la fecha límite de una tarjeta.
export function mesesPagoDe(cuenta) {
    const porDefecto = plazoPorDefecto(dia(cuenta), cuenta.diaPago || dia(cuenta));
    if (cuenta.mesesPago === undefined || cuenta.mesesPago === null) return porDefecto;
    const m = Number(cuenta.mesesPago);
    if (!Number.isInteger(m) || m < 0 || m > MAX_MESES_PAGO) return porDefecto;
    return Math.max(m, porDefecto);   // nunca vence antes de cortar
}

// Fecha límite según el día de pago configurado, sin ajustar por fin de semana.
export function fechaPagoNominal(cuenta, corte) {
    return fechaEnMes(sumarMeses(mesKey(corte), mesesPagoDe(cuenta)), cuenta.diaPago || dia(cuenta));
}

// Fecha límite de pago del estado que cierra en `corte`. Si cae en sábado o
// domingo se adelanta al viernes anterior (salvo que ese viernes no sea posterior al corte).
export function fechaPagoDe(cuenta, corte) {
    const fecha = fechaPagoNominal(cuenta, corte);
    const semana = aFecha(fecha).getDay();   // 0 = domingo, 6 = sábado
    if (semana !== 0 && semana !== 6) return fecha;
    const viernes = sumarDias(fecha, semana === 6 ? -1 : -2);
    return viernes > corte ? viernes : fecha;
}

// Revisa corte, pago y plazo juntos. → texto del error, o null si están bien.
// (Una tarjeta puede no tener fechas: entonces no se le calcula próximo pago.)
export function errorFechasTarjeta({ diaCorte, diaPago, mesesPago }) {
    const vacio = (x) => x === null || x === undefined || x === '';
    const diaValido = (x) => Number.isInteger(Number(x)) && Number(x) >= 1 && Number(x) <= 31;
    if (!vacio(diaCorte) && !diaValido(diaCorte)) return 'El día de corte debe ser del 1 al 31';
    if (!vacio(diaPago) && !diaValido(diaPago)) return 'El día de pago debe ser del 1 al 31';
    if (vacio(diaPago)) return null;
    if (vacio(diaCorte)) return 'Pon también el día de corte';
    if (vacio(mesesPago)) return null;
    const m = Number(mesesPago);
    if (!Number.isInteger(m) || m < 0 || m > MAX_MESES_PAGO) return `El plazo debe ser de 0 a ${MAX_MESES_PAGO} meses`;
    if (m === 0 && Number(diaPago) <= Number(diaCorte)) return 'Si se paga el mismo mes, el día de pago debe ser después del corte';
    return null;
}

// Primer corte en o después de `fecha`: ahí se factura la primera mensualidad de una compra a MSI.
export function primerCorteDesde(cuenta, fecha) {
    const enMes = fechaEnMes(mesKey(fecha), dia(cuenta));
    return enMes >= fecha ? enMes : fechaEnMes(sumarMeses(mesKey(fecha), 1), dia(cuenta));
}

// Meses completos entre dos fechas (por mes calendario).
export function mesesEntre(desde, hasta) {
    const [y1, m1] = mesKey(desde).split('-').map(Number);
    const [y2, m2] = mesKey(hasta).split('-').map(Number);
    return (y2 - y1) * 12 + (m2 - m1);
}

// Mensualidad de una compra a MSI que se factura en el corte `corte`, o 0.
export function mensualidadMSI(cuenta, tx, corte) {
    const meses = Number(tx.msi) || 0;
    const primerCorte = primerCorteDesde(cuenta, tx.fecha);
    if (corte < primerCorte) return 0;
    return mesesEntre(primerCorte, corte) < meses ? Number(tx.monto) / meses : 0;
}

const r2 = (n) => Math.round(n * 100) / 100;

// Monto del estado de cuenta que cierra en `corte`: compras del ciclo (las
// de MSI solo con su mensualidad) menos cashback/abonos del ciclo.
export function montoEstado(cuenta, transacciones, corte) {
    return Math.max(0, montoEstadoConSigno(cuenta, transacciones, corte));
}

// Igual, pero negativo si los reembolsos superan a las compras (saldo a favor).
export function montoEstadoConSigno(cuenta, transacciones, corte) {
    const desde = cortePrevio(cuenta, corte);
    let total = 0;
    transacciones.forEach(tx => {
        if (tx.cuentaId !== cuenta.id) return;
        if (tx.tipo === 'gasto') {
            if (Number(tx.msi) > 1) total += mensualidadMSI(cuenta, tx, corte);
            else if (tx.fecha > desde && tx.fecha <= corte) total += Number(tx.monto) || 0;
        } else if (tx.tipo === 'ingreso' && !tx.abonoDe && tx.fecha > desde && tx.fecha <= corte) {
            // Cashback y reembolsos bajan el estado; un abono de Te deben es un pago (abonadoDesde).
            total -= Number(tx.monto) || 0;
        }
    });
    return r2(total);
}

// Compras hechas después del último corte (se pagarán en el siguiente ciclo).
export function porFacturar(cuenta, transacciones, hoy = new Date()) {
    const corte = ultimoCorte(cuenta, hoy);
    return r2(transacciones.reduce((a, tx) => {
        if (tx.cuentaId !== cuenta.id || tx.fecha <= corte) return a;
        if (tx.tipo === 'gasto' && !(Number(tx.msi) > 1)) return a + (Number(tx.monto) || 0);
        if (tx.tipo === 'ingreso' && !tx.abonoDe) return a - (Number(tx.monto) || 0);
        return a;
    }, 0));
}

// ¿El usuario marcó como pagado el estado del periodo ('AAAA-MM') o uno posterior?
export const estaMarcada = (cuenta, periodo) => !!cuenta.pagadoPeriodo && cuenta.pagadoPeriodo >= periodo;

export const esPagoA = (cuenta) => (tx) => !!tx.fecha && ((tx.tipo === 'transferencia' && tx.cuentaDestinoId === cuenta.id)
    || (tx.tipo === 'ingreso' && !!tx.abonoDe && tx.cuentaId === cuenta.id));

// Pagos que cuentan para el estado que cierra en `corte`: los hechos desde el día
// del corte (incluido). Son tus transferencias y los abonos que alguien te hace
// directo a la tarjeta por una compra que hiciste por él (Te deben).
export function abonadoDesde(cuenta, transacciones, corte) {
    const pagos = transacciones.filter(esPagoA(cuenta));
    const total = r2(pagos.filter(tx => tx.fecha >= corte).reduce((a, tx) => a + (Number(tx.monto) || 0), 0));
    // Lo normal: el estado anterior venció antes de este corte y no compite por los pagos.
    if (!cuenta.diaPago || fechaPagoDe(cuenta, cortePrevio(cuenta, corte)) < corte) return total;
    return r2(total - tomadoPorAnteriores(cuenta, transacciones, pagos, corte));
}

// Con un mes o más de plazo, un pago hecho desde `corte` puede ser del estado
// anterior, que aún no vence: primero cubre lo que le falte al más viejo. Se
// repasan los estados anteriores en orden para saber cuánto les faltaba.
function tomadoPorAnteriores(cuenta, transacciones, pagos, corte) {
    const primera = transacciones.reduce((min, tx) => (tx.fecha && tx.fecha < min ? tx.fecha : min), corte);
    const estados = [];
    for (let c = cortePrevio(cuenta, corte), i = 0; c >= primera && i < 24; c = cortePrevio(cuenta, c), i++) {
        estados.unshift({ corte: c, vence: fechaPagoDe(cuenta, c), falta: estaMarcada(cuenta, mesKey(c)) ? 0 : montoEstado(cuenta, transacciones, c) });
    }
    let tomado = 0;
    [...pagos].sort((a, b) => a.fecha.localeCompare(b.fecha)).forEach(tx => {
        let queda = Number(tx.monto) || 0;
        estados.forEach(e => {
            if (tx.fecha < e.corte || tx.fecha > e.vence) return;
            const usa = Math.min(queda, e.falta);
            e.falta = r2(e.falta - usa); queda = r2(queda - usa);
            if (tx.fecha >= corte) tomado += usa;
        });
    });
    return tomado;
}

// Pago para no generar intereses del estado vigente.
export function pagoSinIntereses(cuenta, transacciones, hoy = new Date()) {
    return montoEstado(cuenta, transacciones, ultimoCorte(cuenta, hoy));
}

// Estado del pago vigente: días a la fecha límite (negativo = vencida),
// monto, lo abonado, lo pendiente y si ya está pagada (por abonos o porque
// el usuario la marcó en este periodo). Es el del último corte, salvo que uno
// anterior todavía no venza y tenga pendiente: ese se paga primero.
export function estadoPago(cuenta, transacciones, hoy = new Date()) {
    if (!cuenta.diaPago) return null;
    const ultimo = ultimoCorte(cuenta, hoy);
    const abiertos = [];
    for (let c = cortePrevio(cuenta, ultimo); fechaPagoDe(cuenta, c) >= hoyISO(hoy) && abiertos.length < MAX_MESES_PAGO; c = cortePrevio(cuenta, c)) abiertos.unshift(c);
    return abiertos.map(c => detallePago(cuenta, transacciones, c, hoy)).find(e => !e.pagada)
        || detallePago(cuenta, transacciones, ultimo, hoy);
}

function detallePago(cuenta, transacciones, corte, hoy) {
    const fechaPago = fechaPagoDe(cuenta, corte);
    const pago = montoEstado(cuenta, transacciones, corte);
    const abonado = abonadoDesde(cuenta, transacciones, corte);
    const periodo = mesKey(corte);
    const marcada = estaMarcada(cuenta, periodo);
    const pendiente = marcada ? 0 : Math.max(0, r2(pago - abonado));
    return {
        corte, fechaPago, periodo, pago, abonado, pendiente, marcada,
        pagada: marcada || pendiente === 0,
        dias: diasEntre(hoyISO(hoy), fechaPago),
    };
}
