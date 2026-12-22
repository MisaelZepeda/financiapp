// Suscripciones detectadas, subidas de precio y buscador.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { claveCargo, detectarSuscripciones, subidasDePrecio } from '../js/domain/suscripciones.js';
import { buscarTodo, coincide } from '../js/domain/buscar.js';
import { construirAvisos } from '../js/domain/notificaciones.js';

const HOY = new Date(2026, 11, 22, 12);
const g = (desc, monto, fecha, x = {}) => ({ tipo: 'gasto', desc, monto, fecha, cuentaId: 'nu', categoriaId: 'otros', ...x });
const mensual = (desc, montos, dia, x) => montos.map((m, i) => g(desc, m, `2026-${String(12 - montos.length + 1 + i).padStart(2, '0')}-${dia}`, x));

test('nombre del cargo: sin acentos, folios ni meses', () => {
    assert.equal(claveCargo('NETFLIX 0425'), 'netflix');
    assert.equal(claveCargo('Renta diciembre'), claveCargo('renta'));
    assert.equal(claveCargo('Teléfono/Móvil #2'), 'telefono-movil');
});

test('detecta cargos mensuales y descarta lo demás', () => {
    const d = (txs, recs, ign) => detectarSuscripciones(txs, recs, ign, HOY);
    const gym = mensual('Gimnasio Zona', [500, 500, 520], '10');
    assert.deepEqual(d(gym), [{ clave: 'gimnasio-zona', desc: 'Gimnasio Zona', monto: 520, cuentaId: 'nu', categoriaId: 'otros', diaMes: 10, veces: 3, ultima: '2026-12-10', proximaFecha: '2027-01-10' }]);
    assert.equal(d(gym.slice(1)).length, 0);                                       // solo 2 y no es conocida
    assert.equal(d(mensual('Netflix', [219, 219], '12')).length, 1);               // suscripción conocida
    assert.equal(d(gym, [{ desc: 'gimnasio zona', tipo: 'gasto' }]).length, 0);    // ya es pago fijo
    assert.equal(d(gym, [], { 'gimnasio-zona': true }).length, 0);                 // "No sugerir"
    assert.equal(d(gym.map(t => ({ ...t, paraTercero: 'Ana' }))).length, 0);
    assert.equal(d(gym.map(t => ({ ...t, msi: 6 }))).length, 0);
    assert.equal(d(mensual('Regalo', [100, 900, 300], '05')).length, 0);           // montos muy distintos
    assert.equal(d(mensual('Restaurante', [420, 480, 510], '06', { categoriaId: 'comida' })).length, 0);   // hábito, no recibo
    assert.equal(d(mensual('Luz', [600, 700, 640], '08', { categoriaId: 'servicios' })).length, 1);        // recibo que varía
    assert.equal(d(['2026-08-10', '2026-09-10', '2026-10-10'].map(f => g('Curso', 300, f))).length, 0);   // ya terminó
    const cafe = ['2026-10-10', '2026-10-17', '2026-11-10', '2026-11-17', '2026-12-10', '2026-12-17'].map(f => g('Café', 85, f));
    assert.equal(d(cafe).length, 0);                                               // varias veces al mes
});

test('subidas de precio: solo si antes era estable', () => {
    const s = (txs, recs) => subidasDePrecio(txs, recs, HOY).map(x => [x.desc, x.antes, x.ahora, x.recurrenteId]);
    assert.deepEqual(s(mensual('Spotify', [129, 129, 149], '13')), [['Spotify', 129, 149, null]]);
    assert.deepEqual(s(mensual('Spotify', [149, 149, 129], '13')), []);            // bajó
    assert.deepEqual(s(mensual('Luz', [600, 640, 700], '08')), []);                // varía siempre
    const fijo = { id: 'n', desc: 'Netflix', tipo: 'gasto', frecuencia: 'mensual', monto: 219 };
    const txs = mensual('Netflix', [219, 249], '12', { recurrenteId: 'n' });
    assert.deepEqual(s(txs, [fijo]), [['Netflix', 219, 249, 'n']]);
    assert.deepEqual(s(txs, [{ ...fijo, monto: 249 }]), []);                       // ya lo actualizaste
});

test('avisos de suscripciones: aparecen y se pueden descartar', () => {
    const datos = { cuentas: [], categorias: [], metas: [], recurrentes: [], transacciones: mensual('Spotify', [129, 129, 149], '13') };
    const a = construirAvisos(datos, HOY);
    assert.deepEqual(a.map(x => x.titulo), ['Spotify subió de precio', 'Spotify se repite cada mes']);
    a.forEach(x => assert.doesNotMatch(x.key, /[.#$/[\]\s]/));
    assert.equal(construirAvisos({ ...datos, ignoradas: { spotify: true }, descartadas: { [a[0].key]: 1 } }, HOY).length, 0);
});

test('buscador: acentos, varias palabras, montos y etiquetas', () => {
    assert.ok(coincide('Café de la esquina', 'CAFE esquina'));
    assert.ok(!coincide('Café', 'cafe esquina'));
    const datos = {
        secciones: [{ titulo: 'Pagos fijos', claves: 'suscripciones' }],
        cuentas: [{ id: 'nu', nombre: 'NU Crédito', banco: 'Nu', digitos: '1234' }, { id: 'n', nombre: 'Nómina' }],
        categorias: [{ id: 'c', nombre: 'Comida' }], metas: [{ id: 'm', nombre: 'Viaje a Japón' }],
        recurrentes: [{ id: 'r', desc: 'Netflix', monto: 219 }], personas: [{ nombre: 'Juan' }],
        transacciones: [
            { id: '1', tipo: 'gasto', desc: 'Tacos', monto: 1250.5, cuentaId: 'nu', categoriaId: 'c', etiquetas: ['vacaciones'] },
            { id: '2', tipo: 'transferencia', monto: 300, cuentaId: 'n', cuentaDestinoId: 'nu' },
        ],
    };
    const ids = (q, k) => buscarTodo(q, datos)[k].map(x => x.id || x.nombre || x.titulo);
    assert.deepEqual(ids('$1,250.50', 'movimientos'), ['1']);
    assert.deepEqual(ids('#vacaciones', 'movimientos'), ['1']);
    assert.deepEqual(ids('tacos comida', 'movimientos'), ['1']);
    assert.deepEqual(ids('nu credito', 'movimientos'), ['1', '2']);
    assert.deepEqual([ids('1234', 'cuentas'), ids('japon', 'metas'), ids('netflix', 'recurrentes'), ids('juan', 'personas'), ids('suscrip', 'secciones')], [['nu'], ['m'], ['r'], ['Juan'], ['Pagos fijos']]);
    assert.equal(buscarTodo(' ', datos), null);
    assert.equal(buscarTodo('a', datos), null);
});
