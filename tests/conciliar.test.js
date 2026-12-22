// Conciliar una tarjeta con lo que dice el banco.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { lineasEstado, segunMorralla, posiblesCausas, sumaLineas, cortesRecientes, admitePendiente } from '../js/domain/conciliar.js';
import { montoEstado, abonadoDesde } from '../js/domain/tarjetas.js';

const HOY = new Date(2026, 11, 22, 12);
const MP = { id: 'mp', nombre: 'MercadoPago', tipo: 'credito', diaCorte: 13, diaPago: 23, mesesPago: 0 };
const C = '2026-12-13';
let n = 0;
const gasto = (monto, fecha, x = {}) => ({ id: `t${n++}`, tipo: 'gasto', cuentaId: 'mp', monto, fecha, ...x });
const pago = (monto, fecha) => ({ id: `t${n++}`, tipo: 'transferencia', cuentaId: 'nom', cuentaDestinoId: 'mp', monto, fecha });
const causas = (transacciones, diferencia, x = {}) => posiblesCausas({ cuenta: MP, transacciones, corte: C, diferencia, ...x });
const tipos = (...a) => causas(...a).map(c => c.tipo);

test('conciliar: caso real de MercadoPago ($542.22 por pagar contra $32 a favor)', () => {
    const extra = gasto(574.22, '2026-11-25');
    const txs = [gasto(2899.86, '2026-11-20'), extra, pago(2931.86, C)];
    assert.equal(segunMorralla(MP, txs, C), 3474.08);
    assert.equal(segunMorralla(MP, txs, C, true), 542.22);
    const dif = 542.22 - (-32);
    assert.deepEqual(causas(txs, dif, { conPagos: true }).map(c => [c.tipo, c.txs[0].id]), [['sobra', extra.id]]);
    // Al quitarlo, Morralla llega al mismo saldo a favor que el banco.
    assert.equal(segunMorralla(MP, txs.filter(t => t !== extra), C, true), -32);
});

test('conciliar: la lista suma lo mismo que el estado', () => {
    const txs = [
        gasto(1000, '2026-11-13'), gasto(100, '2026-11-14'), gasto(50.5, C), gasto(70, '2026-12-14'),
        gasto(1000, '2026-10-01', { msi: 3 }), gasto(900, '2026-08-01', { msi: 3 }), gasto(5, '2026-12-01', { cuentaId: 'otra' }),
        { id: 'r', tipo: 'ingreso', cuentaId: 'mp', monto: 20, fecha: '2026-12-02' },
        { id: 'a', tipo: 'ingreso', cuentaId: 'mp', monto: 40, fecha: '2026-12-15', abonoDe: 'Juan' }, pago(60, '2026-12-16'), pago(9, '2026-12-01'),
    ];
    assert.equal(sumaLineas(lineasEstado(MP, txs, C)), montoEstado(MP, txs, C));
    assert.equal(sumaLineas(lineasEstado(MP, txs, C, true)), Math.round((montoEstado(MP, txs, C) - abonadoDesde(MP, txs, C)) * 100) / 100);
});

test('conciliar: cuando Morralla cuenta de más', () => {
    assert.deepEqual(tipos([gasto(250, '2026-12-01'), gasto(250, '2026-12-02'), gasto(80, '2026-12-03')], 250), ['repetido']);
    assert.deepEqual(tipos([gasto(250, '2026-12-12')], 250), ['cercaCorte']);
    assert.deepEqual(causas([gasto(1200, '2026-12-01')], 1000).map(c => [c.tipo, c.meses]), [['eraMSI', 6]]);
    assert.deepEqual(tipos([gasto(150, '2026-12-01')], 300), ['alReves']);
    assert.deepEqual(tipos([gasto(100, '2026-11-01'), pago(130, '2026-11-20'), gasto(80, '2026-12-01')], 30), ['previoFavor']);
    const r = causas([gasto(101.1, '2026-12-01'), gasto(202.2, '2026-12-05'), gasto(33, '2026-12-06')], 303.3);
    assert.deepEqual([r[0].tipo, r[0].txs.length], ['varios', 2]);
    assert.deepEqual(tipos([gasto(100, '2026-12-01')], 77), []);
});

test('conciliar: cuando al banco le aparece algo más', () => {
    assert.deepEqual(tipos([gasto(320, '2026-11-12')], -320), ['corteAnterior', 'previoPendiente']);
    assert.deepEqual(tipos([gasto(320, '2026-12-03', { cuentaId: 'nom' })], -320), ['otraCuenta']);
    assert.deepEqual(tipos([], -219, { recurrentes: [{ id: 'n', desc: 'Netflix', tipo: 'gasto', monto: 219, cuentaId: 'mp', proximaFecha: '2026-12-10' }] }), ['pagoFijo']);
    assert.deepEqual(tipos([gasto(900, '2026-09-01', { msi: 3 })], -300), ['previoPendiente', 'msiTerminada']);
    assert.deepEqual(tipos([gasto(900, '2026-12-01', { msi: 3 })], -600), ['msiCompleta']);
    assert.deepEqual(tipos([gasto(900, '2026-12-01'), pago(400, '2026-12-20')], -400, { conPagos: true }), ['pagoSinAplicar']);
    assert.deepEqual(tipos([], -50), []);
    assert.deepEqual(tipos([gasto(10, '2026-12-01')], 0), []);
});

test('conciliar: cortes y pendiente solo en el estado vigente', () => {
    assert.deepEqual(cortesRecientes(MP, HOY), [C, '2026-11-13', '2026-10-13']);
    assert.equal(admitePendiente(MP, [], C, HOY), true);
    assert.equal(admitePendiente(MP, [], '2026-11-13', HOY), false);
});
