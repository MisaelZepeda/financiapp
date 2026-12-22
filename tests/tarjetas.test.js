// Próximo pago de tarjetas: corte, día de pago y meses de plazo (casos reales de dic 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { fechaPagoDe, fechaPagoNominal, mesesPagoDe, abonadoDesde, estadoPago, errorFechasTarjeta } from '../js/domain/tarjetas.js';
import { plazosPorMigrar } from '../js/domain/plazos.js';
import { eventosMes } from '../js/domain/calendario.js';
import { proyectarFinDeMes } from '../js/domain/proyeccion.js';
import { validarCuenta, respCuentas } from '../push-worker/src/api.js';

const plata = { id: 'plata', nombre: 'PlataCard', tipo: 'credito', diaCorte: 7, diaPago: 7, mesesPago: 1 };
const mp = { id: 'mp', nombre: 'MercadoPago', tipo: 'credito', diaCorte: 13, diaPago: 23, mesesPago: 0 };
const dia = (y, m, d) => new Date(y, m - 1, d, 12);
const gasto = (cuentaId, monto, fecha) => ({ tipo: 'gasto', monto, fecha, cuentaId, categoriaId: 'otros' });
const pago = (cuentaDestinoId, monto, fecha) => ({ tipo: 'transferencia', subtipo: 'pago_tdc', monto, fecha, cuentaId: 'deb', cuentaDestinoId });

test('PlataCard: el estado del 7 de diciembre vence el 7 de enero', () => {
    const txs = [gasto('plata', 1111.11, '2026-12-01')];
    const e = estadoPago(plata, txs, dia(2026, 12, 22));
    assert.deepEqual([e.corte, e.fechaPago, e.pago, e.abonado, e.pendiente, e.dias], ['2026-12-07', '2027-01-07', 1111.11, 0, 1111.11, 16]);
});

test('fecha límite de RappiCard, MercadoPago y NU Crédito', () => {
    assert.equal(fechaPagoDe({ diaCorte: 30, diaPago: 19, mesesPago: 1 }, '2026-11-30'), '2026-12-18');   // el 19 es sábado
    assert.equal(fechaPagoDe(mp, '2026-12-13'), '2026-12-23');
    assert.equal(fechaPagoDe({ diaCorte: 18, diaPago: 28, mesesPago: 0 }, '2026-12-18'), '2026-12-28');
    // Dos meses de plazo, y un día que no existe en el mes se recorta al último.
    assert.equal(fechaPagoDe({ diaCorte: 7, diaPago: 5, mesesPago: 2 }, '2026-12-07'), '2027-02-05');
    assert.equal(fechaPagoDe({ diaCorte: 30, diaPago: 31, mesesPago: 1 }, '2027-01-30'), '2027-02-26');   // el 28 es domingo
});

test('un pago el mismo día del corte cuenta para ese estado', () => {
    const txs = [gasto('mp', 3474.08, '2026-12-05'), pago('mp', 2931.86, '2026-12-13')];
    const e = estadoPago(mp, txs, dia(2026, 12, 14));
    assert.deepEqual([e.pago, e.abonado, e.pendiente], [3474.08, 2931.86, 542.22]);
    // El día antes del corte sigue siendo del estado anterior.
    assert.equal(abonadoDesde(mp, [pago('mp', 100, '2026-12-12')], '2026-12-13'), 0);
});

test('un mes de plazo: el 7 de enero vence un estado y corta otro', () => {
    const txs = [gasto('plata', 1000, '2026-12-01'), gasto('plata', 400, '2026-12-20')];
    const enero7 = dia(2027, 1, 7);
    const antes = estadoPago(plata, txs, enero7);
    assert.deepEqual([antes.corte, antes.pendiente, antes.dias], ['2026-12-07', 1000, 0]);   // primero el que vence hoy
    // Ese pago salda diciembre y no se descuenta también de enero.
    const pagado = [...txs, pago('plata', 1000, '2027-01-07')];
    const luego = estadoPago(plata, pagado, enero7);
    assert.deepEqual([luego.corte, luego.fechaPago, luego.abonado, luego.pendiente], ['2027-01-07', '2027-02-05', 0, 400]);
    // Si paga los dos juntos, lo que sobra de diciembre va a enero.
    assert.equal(estadoPago(plata, [...txs, pago('plata', 1400, '2027-01-07')], enero7).pagada, true);
    // Con diciembre ya saldado, un pago el día del corte es de enero.
    const adelantado = [...txs, pago('plata', 1000, '2026-12-28'), pago('plata', 150, '2027-01-07')];
    assert.equal(estadoPago(plata, adelantado, enero7).pendiente, 250);
    // Marcar enero como pagado no hace reaparecer diciembre.
    assert.equal(estadoPago({ ...plata, pagadoPeriodo: '2027-01' }, txs, enero7).pagada, true);
});

test('dos meses de plazo: calendario y proyección ven el estado de dos meses antes', () => {
    const c = { ...plata, id: 'dos', diaPago: 20, mesesPago: 2 };
    const deb = { id: 'deb', tipo: 'debito', saldoInicial: 0 };
    const txs = [gasto('dos', 500, '2026-12-01')];
    const feb = eventosMes('2027-02', { cuentas: [c], transacciones: txs }, dia(2027, 2, 10)).filter(e => e.tipo === 'pago' && e.monto > 0);
    assert.deepEqual(feb.map(e => [e.fecha, e.monto]), [['2027-02-19', 500]]);
    const p = proyectarFinDeMes({ cuentas: [deb, c], saldos: { deb: 2000 }, transacciones: txs }, dia(2027, 2, 10));
    assert.equal(p.detalle.tarjetas, 500);
    assert.equal(estadoPago(c, txs, dia(2027, 2, 10)).fechaPago, '2027-02-19');
});

test('migración: cada tarjeta conserva sus fechas; PlataCard queda 7, 7 y 1 mes', () => {
    const cuentas = {
        rappi: { nombre: 'RappiCard', banco: 'Rappi', tipo: 'credito', diaCorte: 30, diaPago: 19 },
        mp: { nombre: 'MercadoPago', tipo: 'credito', diaCorte: 13, diaPago: 23 },
        plata: { nombre: 'PlataCard', banco: 'Plata', tipo: 'credito', diaCorte: 7, diaPago: 17 },
        sinFechas: { nombre: 'Otra', tipo: 'credito' },
        deb: { nombre: 'Nómina', tipo: 'debito' },
        lista: { nombre: 'Nu', tipo: 'credito', diaCorte: 18, diaPago: 28, mesesPago: 1 },
    };
    assert.deepEqual(plazosPorMigrar(cuentas), {
        'cuentas/rappi/mesesPago': 1, 'cuentas/mp/mesesPago': 0,
        'cuentas/plata/diaCorte': 7, 'cuentas/plata/diaPago': 7, 'cuentas/plata/mesesPago': 1,
    });
    assert.deepEqual(plazosPorMigrar({ plata: { ...plata, diaPago: 9 } }), {});   // ya migrada: no se vuelve a tocar
    // Para cualquier par de días, el plazo migrado da la misma fecha que antes.
    for (let corte = 1; corte <= 31; corte++) for (let p = 1; p <= 31; p++) {
        const c = { nombre: 'X', tipo: 'credito', diaCorte: corte, diaPago: p };
        assert.equal(plazosPorMigrar({ c })['cuentas/c/mesesPago'], p > corte ? 0 : 1);
        assert.equal(mesesPagoDe(c), p > corte ? 0 : 1);
    }
});

test('validación de fechas: días 1–31 y plazo 0–2', () => {
    assert.equal(errorFechasTarjeta(plata), null);
    assert.equal(errorFechasTarjeta({}), null);
    assert.match(errorFechasTarjeta({ ...plata, diaCorte: 32 }), /corte/);
    assert.match(errorFechasTarjeta({ ...plata, diaPago: 0 }), /pago/);
    assert.match(errorFechasTarjeta({ ...plata, diaPago: 7.5 }), /pago/);
    assert.match(errorFechasTarjeta({ ...plata, mesesPago: 3 }), /plazo/);
    assert.match(errorFechasTarjeta({ ...plata, mesesPago: 0 }), /después del corte/);
    assert.match(errorFechasTarjeta({ diaPago: 5, mesesPago: 1 }), /corte/);
});

test('API: lee y corrige mesesPago; sin mandarlo se comporta como antes', () => {
    const v4 = { cuentas: { plata, mp } };
    const patch = (id, b) => validarCuenta(b, v4, { previo: v4.cuentas[id] });
    assert.equal(respCuentas(v4, dia(2026, 12, 22)).cuentas[0].mesesPago, 1);
    assert.equal(patch('mp', { mesesPago: 1 }).cuenta.mesesPago, 1);
    assert.equal(patch('mp', { diaPago: 5 }).cuenta.mesesPago, 1);      // antes: 5 ≤ 13 → mes siguiente
    assert.equal(patch('mp', { digitos: '0582' }).cuenta.mesesPago, 0);
    assert.match(patch('plata', { mesesPago: 3 }).error, /plazo/);
    assert.equal(validarCuenta({ nombre: 'Nueva', tipo: 'credito', diaCorte: 30, diaPago: 19 }, v4).cuenta.mesesPago, 1);
});

test('fecha límite en fin de semana: se adelanta al viernes anterior', () => {
    assert.equal(fechaPagoDe(plata, '2027-01-07'), '2027-02-05');              // domingo 7 → viernes 5
    assert.equal(fechaPagoNominal(plata, '2027-01-07'), '2027-02-07');
    assert.equal(fechaPagoDe(mp, '2027-01-13'), '2027-01-22');                 // sábado 23 → viernes 22
    assert.equal(fechaPagoDe(mp, '2026-12-13'), '2026-12-23');                 // miércoles: igual
    assert.equal(fechaPagoDe({ diaCorte: 14, diaPago: 25, mesesPago: 0 }, '2026-12-14'), '2026-12-25');   // viernes: igual
    // Si el viernes no es posterior al corte, no se mueve.
    assert.equal(fechaPagoDe({ diaCorte: 18, diaPago: 20, mesesPago: 0 }, '2026-12-18'), '2026-12-20');
    // Cruza de mes: el domingo 1 de agosto de 2027 se paga (y sale en el calendario) el viernes 30 de julio.
    const c = { id: 'x', nombre: 'X', tipo: 'credito', diaCorte: 12, diaPago: 1, mesesPago: 1 };
    const txs = [gasto('x', 300, '2027-07-05')];
    const pagos = (mes) => eventosMes(mes, { cuentas: [c], transacciones: txs }, dia(2027, 7, 20)).filter(e => e.tipo === 'pago' && e.monto > 0).map(e => e.fecha);
    assert.deepEqual([pagos('2027-07'), pagos('2027-08')], [['2027-07-30'], []]);
    // El viernes ya es el último día; el sábado sale vencida.
    const compra = [gasto('mp', 100, '2027-01-05')];
    assert.equal(estadoPago(mp, compra, dia(2027, 1, 22)).dias, 0);
    assert.equal(estadoPago(mp, compra, dia(2027, 1, 23)).dias, -1);
});
