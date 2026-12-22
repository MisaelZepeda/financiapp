// Inicio: apartados, línea de tiempo y bloques.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { estadoApartado, totalApartado, metasConCuentas } from '../js/domain/apartados.js';
import { bloquesInicio, moverBloque, alternarBloque } from '../js/domain/bloques.js';
import { loQueViene } from '../js/domain/calendario.js';
import { construirAvisos } from '../js/domain/notificaciones.js';
import { patrimonio } from '../js/domain/saldos.js';

const HOY = new Date(2026, 11, 22, 12);
const nomina = { id: 'nom', nombre: 'Nómina', tipo: 'debito', apartado: 20000 };

test('apartado: separa sin cambiar el saldo y avisa si lo usas', () => {
    assert.deepEqual(estadoApartado(nomina, 32400), { monto: 20000, libre: 12400, usado: 0, cubierto: 20000 });
    assert.deepEqual(estadoApartado(nomina, 19500), { monto: 20000, libre: 0, usado: 500, cubierto: 19500 });
    assert.equal(estadoApartado(nomina, 20000).usado, 0);
    assert.equal(estadoApartado(nomina, -50).cubierto, 0);
    assert.equal(estadoApartado({ tipo: 'debito' }, 100), null);
    assert.equal(estadoApartado({ tipo: 'credito', apartado: 100 }, 500), null);
    assert.equal(totalApartado([nomina, { id: 'x', tipo: 'debito' }], { nom: 19500, x: 10 }), 19500);
    // Tu dinero en total es el mismo con o sin apartado.
    assert.deepEqual(patrimonio([nomina], { nom: 32400 }), patrimonio([{ ...nomina, apartado: null }], { nom: 32400 }));
    const avisos = (saldo) => construirAvisos({ cuentas: [nomina], saldos: { nom: saldo }, transacciones: [], categorias: [], metas: [], recurrentes: [] }, HOY).map(a => a.key);
    assert.deepEqual([avisos(32400), avisos(19500)], [[], ['apartado_nom_2026-12']]);
});

test('apartado ligado a una meta: suma, o no se cuenta dos veces', () => {
    const metas = [{ id: 'f', montoActual: 15000 }, { id: 'otra', montoActual: 10 }];
    const avance = (cuenta, saldo = 32400) => metasConCuentas(metas, [{ ...nomina, ...cuenta }], { nom: saldo }).map(m => m.montoActual);
    assert.deepEqual(avance({ apartadoMetaId: 'f' }), [35000, 10]);
    assert.deepEqual(avance({ apartadoMetaId: 'f', apartadoYaAbonado: true }), [20000, 10]);
    assert.deepEqual(avance({}), [15000, 10]);
    assert.deepEqual(avance({ apartadoMetaId: 'f' }, 19500), [34500, 10]);   // solo lo que sigue en la cuenta
    const m = metasConCuentas([{ id: 'a', montoActual: 100, cuentaId: 'alc' }], [{ id: 'alc', tipo: 'efectivo' }], { alc: 53 })[0];
    assert.deepEqual([m.montoActual, m.abonado, m.deCuenta], [153, 100, 53]);   // las ligadas a la antigua alcancía no pierden avance
});

test('lo que viene: pagos, cortes e ingresos por fecha', () => {
    const gasto = (cuentaId, monto, fecha) => ({ tipo: 'gasto', cuentaId, monto, fecha });
    const datos = {
        cuentas: [
            { id: 'mp', nombre: 'MercadoPago', tipo: 'credito', diaCorte: 13, diaPago: 23, mesesPago: 0 },
            { id: 'plata', nombre: 'PlataCard', tipo: 'credito', diaCorte: 7, diaPago: 7, mesesPago: 1 },
            { id: 'rappi', nombre: 'RappiCard', tipo: 'credito', diaCorte: 30, diaPago: 19, mesesPago: 1 },
            nomina,
        ],
        transacciones: [gasto('mp', 1240, '2026-12-01'), gasto('plata', 1110, '2026-12-01'), { tipo: 'transferencia', cuentaId: 'nom', cuentaDestinoId: 'plata', monto: 110, fecha: '2026-12-10' }],
        recurrentes: [
            { id: 'q', desc: 'Quincena', tipo: 'ingreso', monto: 9500, frecuencia: 'quincenal', proximaFecha: '2026-12-30', cuentaId: 'nom' },
            { id: 'n', desc: 'Netflix', tipo: 'gasto', monto: 219, frecuencia: 'mensual', diaMes: 20, proximaFecha: '2026-12-20', cuentaId: 'nom' },
            { id: 'p', desc: 'Pausado', tipo: 'gasto', monto: 1, frecuencia: 'mensual', proximaFecha: '2026-12-25', activo: false },
        ],
    };
    assert.deepEqual(loQueViene(datos, HOY).map(e => [e.fecha, e.titulo, e.monto, e.atrasado]), [
        ['2026-12-20', 'Netflix', 219, true],
        ['2026-12-23', 'Pago MercadoPago', 1240, false],
        ['2026-12-30', 'Quincena', 9500, false],
        ['2026-12-30', 'Corte RappiCard', null, false],
        ['2027-01-07', 'Pago PlataCard', 1000, false],     // descuenta lo abonado
        ['2027-01-07', 'Corte PlataCard', null, false],
    ]);
    // Pagada: desaparece. Vencida: sale primero.
    const sola = (hoy, extra = []) => loQueViene({ cuentas: [datos.cuentas[0]], transacciones: [datos.transacciones[0], ...extra] }, hoy, 5).filter(e => e.tipo === 'pago');
    assert.deepEqual(sola(HOY, [{ tipo: 'transferencia', cuentaDestinoId: 'mp', monto: 1240, fecha: '2026-12-15' }]), []);
    assert.equal(sola(new Date(2026, 11, 26, 12))[0].atrasado, true);
});

test('lo que viene: el estado que aún no corta sale como estimado, sin duplicar', () => {
    const c = { id: 'c', nombre: 'C', tipo: 'credito', diaCorte: 24, diaPago: 4, mesesPago: 1 };
    const r = loQueViene({ cuentas: [c], transacciones: [{ tipo: 'gasto', cuentaId: 'c', monto: 300, fecha: '2026-12-02' }] }, HOY);
    assert.deepEqual(r.filter(e => e.tipo === 'pago').map(e => [e.fecha, e.monto, e.estimado]), [['2027-01-04', 300, true]]);
});

test('bloques de Inicio: ordenar, ocultar y tolerar datos viejos', () => {
    const ids = (g) => bloquesInicio(g).map(b => b.id);
    assert.deepEqual(ids(null), ['cuentas', 'viene', 'mes', 'finmes', 'categorias']);
    const g = moverBloque(null, 'mes', -1);
    assert.deepEqual(ids(g), ['cuentas', 'mes', 'viene', 'finmes', 'categorias']);
    assert.deepEqual(ids(moverBloque(g, 'cuentas', -1)), ids(g));   // ya es el primero
    const o = alternarBloque(g, 'finmes');
    assert.deepEqual(bloquesInicio(o).filter(b => b.oculto).map(b => b.id), ['finmes']);
    assert.deepEqual(alternarBloque(o, 'finmes').ocultos, []);
    assert.deepEqual(ids({ orden: ['mes', 'alcancia', 'mes'] }), ['mes', 'cuentas', 'viene', 'finmes', 'categorias']);
});
