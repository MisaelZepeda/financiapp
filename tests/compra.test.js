// ¿Con cuál pago? y simulador de meses sin intereses.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { compararTarjetas, pagosPorMes, simularCompra } from '../js/domain/compra.js';

const HOY = new Date(2026, 11, 22, 12);
const F = '2026-12-22';
const mp = { id: 'mp', tipo: 'credito', diaCorte: 13, diaPago: 23, mesesPago: 0, limite: 5000 };
const plata = { id: 'plata', tipo: 'credito', diaCorte: 7, diaPago: 7, mesesPago: 1, limite: 20000 };
const rappi = { id: 'rappi', tipo: 'credito', diaCorte: 30, diaPago: 19, mesesPago: 1 };
const nu = { id: 'nu', tipo: 'credito', diaCorte: 18, diaPago: 28, mesesPago: 0, limite: 10000 };
const gasto = (cuentaId, monto, fecha, x = {}) => ({ tipo: 'gasto', cuentaId, monto, fecha, ...x });

test('¿con cuál pago?: ordena por días para pagar', () => {
    const r = compararTarjetas([mp, plata, rappi, nu, { id: 'deb', tipo: 'debito' }, { id: 'sin', tipo: 'credito' }], {}, { monto: 100, fecha: F });
    assert.deepEqual(r.map(x => [x.cuenta.id, x.fechaPago, x.dias]), [
        ['plata', '2027-02-05', 45],   // el 7 feb es domingo: se adelanta al viernes
        ['nu', '2027-01-28', 37],
        ['mp', '2027-01-22', 31],      // el 23 ene es sábado
        ['rappi', '2027-01-19', 28],
        ['sin', null, null],
    ]);
});

test('¿con cuál pago?: límite insuficiente y compras pegadas al corte', () => {
    const r = compararTarjetas([mp, plata], { mp: 0, plata: 19500 }, { monto: 1000, fecha: F });
    assert.deepEqual(r.map(x => [x.cuenta.id, x.alcanza, x.disponible]), [['mp', true, 5000], ['plata', false, 500]]);
    const pegada = compararTarjetas([nu], {}, { fecha: '2027-01-18' })[0];
    assert.deepEqual([pegada.fechaPago, pegada.siPasa], ['2027-01-28', '2027-02-26']);   // 28 feb es domingo
    assert.equal(compararTarjetas([nu], {}, { fecha: '2027-01-10' })[0].siPasa, null);
});

test('pagos por mes: pendientes, mensualidades y sin duplicar', () => {
    const txs = [gasto('mp', 1000, '2026-12-01'), gasto('mp', 300, '2026-12-15'), gasto('plata', 1200, '2026-11-20', { msi: 3 }),
        { tipo: 'transferencia', cuentaId: 'n', cuentaDestinoId: 'mp', monto: 400, fecha: '2026-12-14' }];
    assert.deepEqual(pagosPorMes([mp, plata], txs, HOY, 4), { '2026-12': 600, '2027-01': 700, '2027-02': 400, '2027-03': 400 });
    // Vencido y sin pagar: se suma en el mes actual.
    assert.equal(pagosPorMes([mp], [gasto('mp', 50, '2026-12-01')], new Date(2027, 0, 5, 12), 2)['2027-01'], 50);
    // Marcada como pagada: no cuenta.
    assert.equal(pagosPorMes([{ ...mp, pagadoPeriodo: '2026-12' }], txs, HOY, 1)['2026-12'], 0);
});

test('simulador: a meses y de contado', () => {
    const base = { cuentas: [mp, nu], transacciones: [gasto('mp', 300, '2026-12-15')], hoy: HOY };
    const s = simularCompra({ ...base, cuentaId: 'nu', monto: 6000, msi: 6 });
    assert.equal(s.mensualidad, 1000);
    assert.deepEqual([s.primerPago, s.ultimoPago], ['2027-01-28', '2027-06-28']);
    assert.deepEqual(s.meses.map(m => [m.mes, m.antes, m.nuevo, m.despues]), [
        ['2026-12', 0, 0, 0], ['2027-01', 300, 1000, 1300], ['2027-02', 0, 1000, 1000], ['2027-03', 0, 1000, 1000],
        ['2027-04', 0, 1000, 1000], ['2027-05', 0, 1000, 1000], ['2027-06', 0, 1000, 1000],
    ]);
    const c = simularCompra({ ...base, cuentaId: 'mp', monto: 500 });
    assert.deepEqual(c.meses.map(m => m.nuevo), [0, 500, 0, 0]);
    assert.equal(base.transacciones.length, 1);   // no guarda nada
    // 24 meses: la suma de lo nuevo es la compra completa.
    const l = simularCompra({ ...base, cuentaId: 'nu', monto: 12000, msi: 24 });
    assert.equal(l.meses.reduce((a, m) => a + m.nuevo, 0), 12000);
});
